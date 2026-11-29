import { useEffect, useRef } from 'react';
import { Dimensions, Platform, type LayoutChangeEvent, type LayoutRectangle } from 'react-native';

type Part = 'sheet' | 'header' | 'form' | 'formScroll' | 'verdictView' | 'scroll' | 'content' |
  'footer' | 'checkAnotherButton' | 'editButton' | 'checkAnotherContainer' | 'editContainer' | 'editLabel';
type Insets = { top: number; right: number; bottom: number; left: number };

/** Compare observed native rectangles, never inferred style values. */
export function getVerdictLayoutChecks(
  r: Partial<Record<Part, LayoutRectangle>>,
  insets: Insets,
) {
  const editBottom = r.footer && r.editContainer && r.editButton
    ? r.footer.y + r.editContainer.y + r.editButton.y + r.editButton.height : null;
  return {
    formCollapsed: r.form ? r.form.height === 0 : null,
    gapBelowHeader: r.header && r.verdictView && r.scroll
      ? r.verdictView.y + r.scroll.y - (r.header.y + r.header.height) : null,
    contentOverflows: r.content && r.scroll
      ? r.content.y + r.content.height > r.scroll.height + 1 : null,
    footerFitsSheet: r.footer && r.sheet
      ? r.footer.y + r.footer.height <= r.sheet.height + 1 : null,
    editHasTouchTarget: r.editButton
      ? r.editButton.height >= 48 && r.editButton.width >= 48 : null,
    editAboveSafeBottom: editBottom !== null && r.sheet
      ? editBottom <= r.sheet.height - Math.max(insets.bottom, 16) + 1 : null,
    editLabelMeasured: r.editLabel ? r.editLabel.width > 0 && r.editLabel.height > 0 : null,
  };
}

/**
 * U-6c: keep until the owner confirms the physical-device layout fix.
 * Rectangles are native onLayout values, relative to each element's parent.
 * No result text, garments, identities, or network traffic is recorded.
 */
export function useVerdictLayoutDiagnostics(
  visible: boolean,
  checkAnotherRendered: boolean,
  insets: Insets,
) {
  const rectangles = useRef<Partial<Record<Part, LayoutRectangle>>>({});
  const current = useRef({ checkAnotherRendered, insets });
  useEffect(() => {
    current.current = { checkAnotherRendered, insets };
  }, [checkAnotherRendered, insets]);

  useEffect(() => {
    if (!(typeof __DEV__ !== 'undefined' && __DEV__) || !visible) return;
    const log = (phase: 'appeared' | 'after_500ms') => {
      const rect = (part: Part) => rectangles.current[part] ?? 'not_measured';
      console.info('[verdict-layout]', JSON.stringify({
        phase,
        platform: Platform.OS,
        windowHeight: Dimensions.get('window').height,
        safeAreaInsets: current.current.insets,
        coordinateSpace: 'parent-relative',
        sheet: rect('sheet'),
        header: rect('header'),
        // Hidden views may not emit a new event. Never report an old height as zero.
        form: rect('form'),
        formScroll: rect('formScroll'),
        formDisplay: 'none',
        formMeasurementMayPrecedeHide: true,
        verdictView: rect('verdictView'),
        scroll: rect('scroll'),
        content: rect('content'),
        footer: rect('footer'),
        checkAnotherButton: current.current.checkAnotherRendered ? rect('checkAnotherButton') : 'missing',
        editButton: rect('editButton'),
        checkAnotherContainer: current.current.checkAnotherRendered ? rect('checkAnotherContainer') : 'missing',
        editContainer: rect('editContainer'),
        editLabel: rect('editLabel'),
        checks: getVerdictLayoutChecks(rectangles.current, current.current.insets),
      }));
    };
    const frame = requestAnimationFrame(() => log('appeared'));
    const timer = setTimeout(() => log('after_500ms'), 500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [visible]);

  return (part: Part) => {
    if (!(typeof __DEV__ !== 'undefined' && __DEV__)) return undefined;
    return (event: LayoutChangeEvent) => {
      const { x, y, width, height } = event.nativeEvent.layout;
      rectangles.current[part] = { x, y, width, height };
    };
  };
}
