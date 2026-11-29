import { useEffect, useRef } from 'react';
import { Dimensions, Platform, type LayoutChangeEvent, type LayoutRectangle } from 'react-native';

type Part = 'sheet' | 'header' | 'form' | 'verdictView' | 'scroll' | 'content' |
  'footer' | 'checkAnotherButton' | 'editButton' | 'checkAnotherContainer' | 'editContainer';
type Insets = { top: number; right: number; bottom: number; left: number };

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
