import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';
import { appButtonBoundary } from './helpers/appButtonBoundary';

const fixture = {
  isPremium: false,
  isGuest: false,
  routes: [] as string[],
  alerts: [] as unknown[],
};
Object.assign(globalThis, { __profilePremium: fixture, IS_REACT_ACT_ENVIRONMENT: true });

const modules: Record<string, string> = {
  'react-native': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    export const ActivityIndicator = host('ActivityIndicator')
    export const Pressable = host('Pressable'), ScrollView = host('ScrollView')
    export const Switch = host('Switch'), Text = host('Text'), TextInput = host('TextInput'), View = host('View')
    export const Platform = { OS: 'ios', select: options => options.ios ?? options.default }
    export const StyleSheet = { create: styles => styles }
  `,
  'react-native-safe-area-context': `export const useSafeAreaInsets = () => ({ top: 24, bottom: 20 })`,
  '@expo/vector-icons': `
    import React from 'react'
    export const Ionicons = props => React.createElement('Ionicons', props)
    export const MaterialCommunityIcons = props => React.createElement('MaterialCommunityIcons', props)
  `,
  'expo-router': `
    const fixture = globalThis.__profilePremium
    export const router = {
      push: route => fixture.routes.push(route),
      replace: route => fixture.routes.push(route),
      back: () => fixture.routes.push('back'),
    }
  `,
  'expo-constants': `export default { expoConfig: { version: 'test' } }`,
  'expo-haptics': `export const selectionAsync = async () => {}`,
  'react-native-reanimated': `
    import React from 'react'
    const View = ({ children, ...props }) => React.createElement('AnimatedView', props, children)
    const Animated = { View }
    const chain = { delay: () => chain, duration: () => chain }
    export default Animated
    export const FadeInDown = chain
    export const useReducedMotion = () => false
  `,
  '@/constants/colors': `export default new Proxy({}, { get: () => '#161A22' })`,
  '@/contexts/AppContext': `
    const fixture = globalThis.__profilePremium
    const noop = () => {}
    const loadWardrobe = async () => {}
    export const useApp = () => ({
      profile: { name: 'Amodka user', constraints: {} },
      updateProfile: noop,
      wardrobeItems: [],
      wardrobeTotalCount: 0,
      loadAllWardrobeItems: loadWardrobe,
      isPremium: fixture.isPremium,
      isGuest: fixture.isGuest,
      authenticatedUserId: fixture.isGuest ? null : 'user-1',
      isLoading: false,
      wearHistory: [],
      affinityActive: false,
      affinitySignalCount: 0,
      weather: null,
      setWeatherEnabled: noop,
      dataUnavailable: false,
      entitlementUnavailable: false,
      retryInitialization: noop,
      clearDeletedAccountLocalData: noop,
    })
  `,
  '@/lib/auth': `export const signOut = async () => {}`,
  '@/lib/query-client': `export const authenticatedApiRequest = async () => ({ json: async () => ({}) })`,
  '@/lib/supabase': `
    export const supabase = { auth: {
      getUser: async () => ({ data: { user: { email: 'test@example.com' } } }),
      getSession: async () => ({ data: { session: null }, error: null }),
    } }
  `,
  '@/constants/accountDeletionCleanup': `
    export const deleteAccountThenClearLocalData = async () => ({ ok: true })
    export const getAccountDeletionFailure = () => null
  `,
  '@/lib/navigation': `export const dismissAllIfPossible = () => {}`,
  '@/constants/weather': `
    export const defaultTempUnit = () => 'C'
    export const formatTemp = value => String(value)
    export const formatTempValue = value => String(value)
  `,
  '@/components/AmodkaErrorState': `export const AmodkaErrorState = () => null`,
  '@/contexts/LuxuryFeedbackContext': `
    const fixture = globalThis.__profilePremium
    export const useDialog = () => ({
      alert: (...args) => fixture.alerts.push(args),
      notify: () => {},
    })
  `,
  '@/components/AiProcessingConsent': `export const AiProcessingConsent = () => null`,
  '@/components/AppButton': appButtonBoundary,
  '@/components/LegalLinks': `export const LegalLinks = () => null`,
  '@/lib/useAiProcessingPreference': `
    const noop = () => {}
    export const useAiProcessingPreference = () => ({
      preference: 'on', loading: false, saving: false, error: null,
      unavailable: false, showConsent: false, refresh: noop, toggle: noop,
      allow: noop, dismiss: noop,
    })
  `,
  '@/lib/profilePresentation': `
    export const getAiProcessingDisplay = () => ({ value: true, caption: null })
    export const getPersonalIntelligenceSubtitle = () => 'Learning together'
    export const getPlanPillLabel = premium => premium ? 'PREMIUM' : 'FREE'
    export const getProfileStyleDna = () => []
    export const getRefinementCounts = () => ({ total: 0 })
    export const getRefinementSummary = () => 'No refinements yet'
    export const shouldShowBeginWardrobe = () => false
  `,
};

const plugin: Plugin = {
  name: 'profile-premium-mounted-boundaries',
  setup(build) {
    build.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(modules, args.path)
        ? { path: args.path, namespace: 'profile-premium-mock' }
        : undefined);
    build.onLoad({ filter: /.*/, namespace: 'profile-premium-mock' }, args =>
      virtualMockModule(modules[args.path]));
  },
};

type Node = {
  children: Array<Node | string>;
  props: Record<string, any>;
  findAllByType: (type: string) => Node[];
};
const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
const renderer = requireProject('react-test-renderer') as {
  create: (element: React.ReactElement) => MountedTree;
};
type MountedTree = { root: Node; unmount: () => void };
const words = (node: Node | string): string =>
  typeof node === 'string' ? node : node.children.map(words).join('');

async function main() {
  const built = await build({
    entryPoints: ['app/(tabs)/profile.tsx'],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    plugins: [plugin],
    external: ['react', 'react/jsx-runtime'],
  });
  const mod = { exports: {} as { default?: React.ComponentType } };
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireProject, mod, mod.exports);
  assert.ok(mod.exports.default, 'loaded the real Profile route');

  const reset = (isPremium: boolean, isGuest = false) => {
    fixture.isPremium = isPremium;
    fixture.isGuest = isGuest;
    fixture.routes.length = 0;
    fixture.alerts.length = 0;
  };
  const mount = async () => {
    let tree!: MountedTree;
    await React.act(async () => {
      tree = renderer.create(React.createElement(mod.exports.default!));
    });
    return tree;
  };
  const press = (node: Node) => React.act(async () => { await node.props.onPress?.(); });
  const textNodes = (tree: MountedTree) => tree.root.findAllByType('Text');
  const byAccessibleLabel = (tree: MountedTree, label: string) =>
    tree.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === label);

  reset(false);
  const free = await mount();
  assert.ok(textNodes(free).some(node => words(node) === 'Your full atelier.'));
  const upgrade = free.root.findAllByType('Pressable').find(node => words(node).includes('Upgrade to Premium'));
  assert.ok(upgrade, 'Free Profile renders its Premium AppButton');
  await press(upgrade!);
  assert.deepEqual(fixture.routes, ['/premium'], 'Upgrade to Premium opens the existing Premium route');
  const diagnostics = byAccessibleLabel(free, 'Deep Diagnostics, Premium feature');
  assert.ok(diagnostics, 'Free Profile shows the gated Diagnostics row');
  assert.equal(words(diagnostics!).includes('PREMIUM'), true, 'Free Diagnostics row carries its lock tag');
  assert.equal(textNodes(free).filter(node => words(node) === 'Deep Diagnostics').length, 1,
    'Diagnostics appears once on Profile');
  const labels = textNodes(free).map(words);
  assert.ok(labels.indexOf('Wear Log') < labels.indexOf('Personal Intelligence'));
  assert.ok(labels.indexOf('Personal Intelligence') < labels.indexOf('Deep Diagnostics'));
  await press(diagnostics!);
  assert.deepEqual(fixture.routes, ['/premium', '/premium'], 'Free Diagnostics opens Premium');
  await React.act(async () => free.unmount());

  reset(true);
  const premium = await mount();
  const premiumDiagnostics = byAccessibleLabel(premium, 'Deep Diagnostics');
  assert.ok(premiumDiagnostics, 'Premium row remains available');
  assert.equal(words(premiumDiagnostics!).includes('PREMIUM'), false, 'Premium row has no lock tag');
  assert.equal(textNodes(premium).filter(node => words(node) === 'Deep Diagnostics').length, 1,
    'Premium Diagnostics appears once, not again under Account');
  assert.ok(textNodes(premium).some(node => words(node) === 'Amodka Premium'));
  await press(premiumDiagnostics!);
  assert.deepEqual(fixture.routes, ['/diagnostics'], 'Premium opens Diagnostics directly');
  await React.act(async () => premium.unmount());

  reset(false, true);
  const guest = await mount();
  const guestDiagnostics = byAccessibleLabel(guest, 'Deep Diagnostics, Premium feature');
  assert.ok(guestDiagnostics, 'Guest can see the row and its Premium tag');
  await press(guestDiagnostics!);
  assert.equal(fixture.alerts.length, 1, 'Guest receives the existing sign-in prompt');
  assert.equal((fixture.alerts[0] as unknown[])[0], 'Sign in to access Premium');
  await React.act(async () => guest.unmount());

  console.log('Mounted Profile Premium card and Diagnostics-row checks passed.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
