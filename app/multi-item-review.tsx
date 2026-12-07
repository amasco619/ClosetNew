import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import * as Crypto from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { AppButton } from '@/components/AppButton';
import Colors from '@/constants/colors';
import { wardrobeCategoryLabel } from '@/constants/wardrobeLabels';
import { colourLabel, colourLabelInSentence } from '@/lib/displayLabels';
import { colorFamilies, useApp } from '@/contexts/AppContext';
import { AiProcessingConsent } from '@/components/AiProcessingConsent';
import { getAiPhotoEntryAction } from '@/lib/aiConsentFlow';
import { authenticatedApiRequest } from '@/lib/query-client';
import { getAiProcessingPreference, setAiProcessingPreference } from '@/lib/aiProcessingPreference';
import { constructMultiItemDraft, B3ConstructionError, type B3RelationshipType, type B3WardrobeFields, type MultiItemClassificationResult } from '@/lib/multiItemConstruction';
import { classificationFailurePresentation, type ClassificationFailurePresentation } from '@/lib/classificationRefusal';
import { runSaveAll, undoSavedItems, type BulkItemCore, type ClassifyResult } from '@/lib/bulkClassifyCore';
import { resolveWardrobeUploadArg } from '@/lib/uploadArg';
import { uploadWardrobeImage, deleteWardrobeImage } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { GarmentTile } from '@/components/GarmentTile';
import { PhotoRefusalNotice } from '@/components/PhotoRefusalNotice';
import { useDialog, useToast } from '@/contexts/LuxuryFeedbackContext';

type Piece = BulkItemCore & { detectionId: string; classification: ClassifyResult; fields: B3WardrobeFields };
const RELATIONSHIPS: { type: B3RelationshipType; label: string }[] = [
  { type: 'coordinated_set', label: 'Matching set' },
  { type: 'multi_item', label: 'Separate pieces' },
  { type: 'layered', label: 'Layered outfit' },
];

export default function MultiItemReview() {
  const { uri } = useLocalSearchParams<{ uri: string }>();
  const { addWardrobeGroupItems, removeWardrobeItem, queueAddedLooksPrompt, authenticatedUserId, isGuest } = useApp();
  const dialog = useDialog();
  const toast = useToast();
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [relationship, setRelationship] = useState<B3RelationshipType>('multi_item');
  const [inferredRelationship, setInferredRelationship] = useState<B3RelationshipType>('multi_item');
  const [relationshipConfidence, setRelationshipConfidence] = useState<number | undefined>();
  const [sharedAttributes, setSharedAttributes] = useState<Record<string, string>>({});
  const [editingColourFor, setEditingColourFor] = useState<string | null>(null);
  const [phase, setPhase] = useState<'checking' | 'consent' | 'loading' | 'review' | 'error'>('checking');
  const [error, setError] = useState('');
  const [failure, setFailure] = useState<ClassificationFailurePresentation | null>(null);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  const started = useRef(false);
  const savingRef = useRef(false);
  useEffect(() => () => { mounted.current = false; }, []);

  const continueInManualEntry = useCallback(() => {
    if (!uri) {
      router.back();
      return;
    }
    router.replace({ pathname: '/add-item', params: { initialUri: uri, manualEntry: 'true' } });
  }, [uri]);

  useEffect(() => {
    void getAiProcessingPreference().then(preference => {
      if (!mounted.current) return;
      const action = getAiPhotoEntryAction(preference);
      if (action === 'analyse') setPhase('loading');
      else if (action === 'show_consent') setPhase('consent');
      else continueInManualEntry();
    }).catch(() => { if (mounted.current) { setError('AI preference could not be checked. No photo was sent.'); setPhase('error'); } });
  }, [continueInManualEntry]);

  useEffect(() => {
    if (phase !== 'loading' || started.current || !uri) return;
    started.current = true;
    void (async () => {
      let stage: 'prepare' | 'classification' | 'construction' | 'crop' = 'prepare';
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw Object.assign(new Error('Sign in to save a group of garments.'), { status: 401 });
        const image = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1024 } }],
          { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG, base64: true });
        if (!image.base64) throw new Error('This photo could not be read.');
        stage = 'classification';
        const response = await authenticatedApiRequest('POST', '/api/classify-garments', { imageBase64: image.base64 });
        const responseBody = await response.json() as MultiItemClassificationResult;
        stage = 'construction';
        const draft = constructMultiItemDraft(responseBody);
        stage = 'crop';
        const cropped = await Promise.all(draft.items.map(async item => {
          const r = item.source.region;
          const originX = Math.min(image.width - 1, Math.round(r.x * image.width));
          const originY = Math.min(image.height - 1, Math.round(r.y * image.height));
          const width = Math.min(image.width - originX, Math.max(1, Math.round(r.width * image.width)));
          const height = Math.min(image.height - originY, Math.max(1, Math.round(r.height * image.height)));
          const crop = await ImageManipulator.manipulateAsync(image.uri,
            [{ crop: { originX, originY, width, height } }],
            { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG });
          return { detectionId: item.detectionId, uri: crop.uri, status: 'settled', fields: item.wardrobeFields,
            classification: item.wardrobeFields as ClassifyResult };
        }));
        if (!mounted.current) return;
        setPieces(cropped);
        setSelected(cropped.map(item => item.detectionId));
        setRelationship(draft.group.relationshipType);
        setInferredRelationship(draft.group.relationshipType);
        setRelationshipConfidence(draft.group.relationshipConfidence);
        setSharedAttributes(draft.group.sharedAttributes);
        setFailure(null);
        setError('');
        setPhase('review');
      } catch (caughtError) {
        if (mounted.current) {
          if (caughtError instanceof B3ConstructionError && caughtError.code === 'invalid_item_count') {
            setFailure(null);
            setError('Could not identify 2–6 separate garments in this photo. Try another photo or use the single-item flow.');
            setPhase('error');
            return;
          }
          const presentation = classificationFailurePresentation(caughtError, {
            localPreparation: stage === 'prepare' || stage === 'crop',
          });
          if (presentation.kind === 'consent') {
            started.current = false;
            setError('');
            setFailure(null);
            try {
              const preference = await getAiProcessingPreference();
              if (!mounted.current) return;
              const action = getAiPhotoEntryAction(preference);
              if (action === 'show_consent') setPhase('consent');
              else if (action === 'manual') continueInManualEntry();
              else {
                setError('Amodka AI could not start. No photo was sent.');
                setPhase('error');
              }
            } catch {
              if (mounted.current) {
                setError('AI preference could not be checked. No photo was sent.');
                setPhase('error');
              }
            }
            return;
          }
          setError('');
          setFailure(presentation);
          setPhase('error');
        }
      }
    })();
  }, [continueInManualEntry, phase, uri]);

  const confirmSave = async () => {
    if (savingRef.current || selected.length < 2) return;
    const selectedPieces = pieces.filter(item => selected.includes(item.detectionId));
    if (selectedPieces.some(item => !item.classification.colorFamily)) return;
    const label = RELATIONSHIPS.find(option => option.type === relationship)?.label ?? relationship;
    const confirmed = await dialog.confirm({
      title: 'Confirm the selected pieces',
      message: `Save these ${selectedPieces.length} independently wearable garments as ${label}?`,
      confirmLabel: 'Confirm and save',
      cancelLabel: 'Keep reviewing',
    });
    if (confirmed) void save(selectedPieces);
  };

  const save = async (selectedPieces: Piece[]) => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      await runSaveAll(selectedPieces.map(item => ({ uri: item.uri, classification: item.classification })), mounted, {
        generateId: () => Crypto.randomUUID(),
        getSession: async () => {
          const userId = (await supabase.auth.getSession()).data.session?.user.id;
          if (!userId) throw new Error('Sign in to save a group of garments.');
          return userId;
        },
        resize: async photo => ImageManipulator.manipulateAsync(photo, [],
          { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG, base64: true }),
        upload: async (userId, base64, id, mimeType, sourceUri) =>
          (await uploadWardrobeImage(userId, base64, id, mimeType as 'image/jpeg' | 'image/png', sourceUri)).signedUrl,
        deleteUploaded: deleteWardrobeImage,
        resolveUploadArg: resolveWardrobeUploadArg,
        addItems: payloads => addWardrobeGroupItems(payloads.map(({ id, photoUri, storagePath }, index) => ({
            ...selectedPieces[index].fields, id, photoUri, storagePath,
          })), {
          relationshipType: relationship,
          relationshipConfidence: relationship === inferredRelationship && selectedPieces.length === pieces.length
            ? relationshipConfidence : undefined,
          sharedAttributes: selectedPieces.length === pieces.length ? sharedAttributes : {},
        }),
        setItems: update => setPieces(prev => update(prev) as Piece[]),
        setSaving,
        onItemHaptic: () => {},
        onSaveError: () => dialog.notify({ title: 'These pieces could not be saved', message: 'Nothing was added. Review the pieces and try again.' }),
        onLocalOnlyComplete: (_uris, permanentFailureMessage) => dialog.notify({
          title: permanentFailureMessage ? 'Photo upload was rejected' : 'Upload still pending',
          message: permanentFailureMessage ?? 'No pieces were saved. Sign in and retry when upload is available.',
          buttonLabel: 'Keep reviewing',
        }),
        onAdded: savedItems => {
          const latest = savedItems[savedItems.length - 1];
          if (latest) {
            queueAddedLooksPrompt({
              count: savedItems.length,
              anchorItemId: latest.id,
              photoUri: savedItems[0]?.photoUri,
            });
          }
          const expectedUserId = authenticatedUserId ?? (isGuest ? null : undefined);
          toast.show({
            message: `${savedItems.length} pieces added to your wardrobe`,
            thumbnailUri: savedItems[0]?.photoUri,
            actionLabel: 'Undo',
            onAction: () => expectedUserId === undefined
              ? Promise.resolve(false)
              : undoSavedItems(savedItems, (id, photoUri) =>
                removeWardrobeItem(id, photoUri, expectedUserId)),
          });
        },
        onDoneHaptic: () => {},
        navigate: () => router.replace('/(tabs)/wardrobe'),
      });
    } finally {
      savingRef.current = false;
    }
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Review pieces</Text>
        <Text style={styles.help}>Confirm each independently wearable piece and how they relate before saving. Only the selected pieces will be added.</Text>
        {(phase === 'checking' || phase === 'loading') && <ActivityIndicator color={Colors.sage} />}
        {phase === 'error' && (
          <>
            {failure?.kind === 'unreadable' ? (
              <PhotoRefusalNotice onManual={() => router.back()} onRemove={() => router.back()} />
            ) : failure?.kind === 'manual' ? (
              <>
                <Text style={styles.name}>{failure.title}</Text>
                <Text style={styles.help}>{failure.hint}</Text>
                <AppButton label={failure.action} onPress={() => router.back()} variant="primary" size="compact" buttonStyle={styles.routeButton} />
              </>
            ) : (
              <>
                <Text style={styles.name}>{failure?.title ?? error}</Text>
                {failure?.hint ? <Text style={styles.help}>{failure.hint}</Text> : null}
                {failure && (
                  <AppButton label={failure.action} onPress={() => {
                    if (failure.kind === 'session') {
                      router.push('/sign-in');
                      return;
                    }
                    started.current = false;
                    setFailure(null);
                    setError('');
                    setPhase('loading');
                  }} variant="primary" size="compact" buttonStyle={styles.routeButton} />
                )}
              </>
            )}
            {error && !failure && (
              <AppButton label="Continue in manual entry" onPress={continueInManualEntry} variant="primary" size="compact" buttonStyle={styles.routeButton} />
            )}
            {failure && <AppButton label="Return to Add Item" onPress={() => router.back()} variant="secondary" size="compact" buttonStyle={styles.routeButton} />}
          </>
        )}
        {phase === 'review' && (
          <>
            <Text style={styles.help}>Colour suggestions are a starting point. Choose or change each colour before saving.</Text>
            {pieces.map(piece => {
              const isSelected = selected.includes(piece.detectionId);
              const colour = piece.classification.colorFamily;
              const showColourChips = !colour || editingColourFor === piece.detectionId;
              return (
                <View key={piece.detectionId} style={styles.pieceWrap}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    onPress={() => setSelected(ids => ids.includes(piece.detectionId)
                      ? ids.filter(id => id !== piece.detectionId) : [...ids, piece.detectionId])}
                    style={styles.piece}>
                    <GarmentTile
                      uri={piece.uri}
                      isCutout={false}
                      variant="card"
                      style={styles.photo}
                      accessibilityLabel={`${piece.classification.subType} garment photo`}
                    />
                    <View style={styles.details}>
                      <Text style={styles.name}>{piece.classification.description}</Text>
                      <Text style={styles.help}>{wardrobeCategoryLabel(piece.classification.category, piece.classification.subType)} · {piece.classification.subType === 'stole' ? 'Stole' : piece.classification.subType}</Text>
                      <Text style={styles.help}>{colour ? `Suggested colour: ${colourLabelInSentence(colour)}` : 'Colour to review'}</Text>
                      {piece.uploadError && <Text style={styles.help}>Upload failed: {piece.uploadError}</Text>}
                    </View>
                    <Text style={styles.name}>{isSelected ? '✓' : '○'}</Text>
                  </Pressable>
                  <View style={styles.colourReview}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${colour ? 'Change' : 'Choose'} colour for ${piece.classification.subType}`}
                      onPress={() => setEditingColourFor(showColourChips && colour ? null : piece.detectionId)}
                    >
                      <Text style={styles.colourAction}>{colour ? 'Change colour' : 'Choose colour'}</Text>
                    </Pressable>
                    {showColourChips && (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <View style={styles.colourChips}>
                          {colorFamilies.map(option => (
                            <Pressable
                              key={option}
                              accessibilityRole="button"
                              accessibilityState={{ selected: colour === option }}
                              onPress={() => {
                                setPieces(current => current.map(item => item.detectionId === piece.detectionId
                                  ? {
                                      ...item,
                                      classification: { ...item.classification, colorFamily: option },
                                      fields: { ...item.fields, colorFamily: option },
                                    }
                                  : item));
                                setEditingColourFor(null);
                              }}
                              style={[styles.colourChip, colour === option && styles.colourChipSelected]}
                            >
                              <Text style={styles.colourChipText}>{colourLabel(option)}</Text>
                            </Pressable>
                          ))}
                        </View>
                      </ScrollView>
                    )}
                  </View>
                </View>
              );
            })}
            <Text style={styles.heading}>Relationship</Text>
            {RELATIONSHIPS.map(option => (
              <Pressable key={option.type} accessibilityRole="radio" accessibilityState={{ checked: relationship === option.type }}
                onPress={() => setRelationship(option.type)} style={styles.option}>
                <Text style={styles.name}>{relationship === option.type ? '◉' : '○'} {option.label}</Text>
              </Pressable>
            ))}
            <AppButton
              disabled={selected.length < 2 || pieces.some(piece => selected.includes(piece.detectionId) && !piece.classification.colorFamily)}
              busy={saving}
              onPress={() => { void confirmSave(); }}
              label={`Confirm ${selected.length} pieces and save`}
              loadingLabel="Saving…"
              variant="primary"
              size="regular"
              buttonStyle={styles.saveButton}
            />
            {selected.length < 2 && <Text style={styles.help}>A group needs at least two confirmed garments. Use Add Item for a single piece.</Text>}
            {pieces.some(piece => selected.includes(piece.detectionId) && !piece.classification.colorFamily) && (
              <Text style={styles.help}>Choose a colour for each selected piece before saving.</Text>
            )}
          </>
        )}
      </ScrollView>
      <AiProcessingConsent
        visible={phase === 'consent'}
        context="upload"
        onDismiss={continueInManualEntry}
        onDecline={() => { void setAiProcessingPreference('declined')
          .then(() => { if (mounted.current) continueInManualEntry(); })
          .catch(() => { if (mounted.current) { setError('Your choice could not be saved. This photo has not been sent.'); setPhase('error'); } }); }}
        onAllow={() => { void setAiProcessingPreference('allowed')
          .then(() => { if (mounted.current) setPhase('loading'); })
          .catch(() => { if (mounted.current) { setError('AI preference could not be saved. No photo was sent.'); setPhase('error'); } }); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 20, paddingTop: 52, paddingBottom: 48 },
  title: { fontSize: 28, fontWeight: '700', color: Colors.textPrimary },
  heading: { marginTop: 20, marginBottom: 8, fontSize: 18, fontWeight: '600', color: Colors.textPrimary },
  help: { color: Colors.textSecondary, lineHeight: 20, marginTop: 6 },
  piece: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, marginTop: 12, backgroundColor: Colors.white },
  pieceWrap: { marginTop: 12 },
  photo: { width: 72, height: 72, borderRadius: 8 },
  details: { flex: 1 },
  colourReview: { paddingHorizontal: 12, paddingBottom: 8, backgroundColor: Colors.white, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  colourAction: { color: Colors.sage, fontWeight: '600', paddingVertical: 7 },
  colourChips: { flexDirection: 'row', gap: 7, paddingBottom: 8 },
  colourChip: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, backgroundColor: Colors.background },
  colourChipSelected: { backgroundColor: Colors.sage },
  colourChipText: { color: Colors.textPrimary, fontSize: 12 },
  name: { color: Colors.textPrimary, fontWeight: '600' },
  option: { padding: 14, marginTop: 6, borderRadius: 12, backgroundColor: Colors.white },
  saveButton: { marginTop: 24, height: 50, minHeight: 50, borderRadius: 16, paddingHorizontal: 16 },
  routeButton: { height: 48, minHeight: 48, marginTop: 10 },
  disabled: { opacity: 0.5 },
});