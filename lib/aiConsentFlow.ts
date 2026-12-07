export type AiConsentContext = 'upload' | 'profile';
export type AiConsentAction = 'decline' | 'not_now' | 'backdrop' | 'back' | 'swipe';
export type AiPhotoPreference = 'checking' | 'unavailable' | 'not_asked' | 'allowed' | 'declined';
export type AiPhotoEntryAction = 'wait' | 'analyse' | 'show_consent' | 'manual';

export function getAiPhotoEntryAction(preference: AiPhotoPreference): AiPhotoEntryAction {
  if (preference === 'checking') return 'wait';
  if (preference === 'allowed') return 'analyse';
  if (preference === 'not_asked') return 'show_consent';
  return 'manual';
}

export function getAiConsentDisposition(
  context: AiConsentContext,
  action: AiConsentAction,
): 'persist_declined' | 'dismiss' {
  return context === 'upload' && action === 'decline'
    ? 'persist_declined'
    : 'dismiss';
}
