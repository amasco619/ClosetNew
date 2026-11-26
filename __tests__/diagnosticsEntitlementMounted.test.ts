import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';
import { appButtonBoundary } from './helpers/appButtonBoundary';

const state = {
  appReady: true,
  isLoading: false,
  isPremium: false,
  wardrobeItems: [],
  profile: {},
  recommendationSlots: [],
  loads: 0,
  routes: [] as string[],
};
Object.assign(globalThis, { __diagnosticsEntitlement: state, IS_REACT_ACT_ENVIRONMENT: true });

const modules: Record<string, string> = {
  'react-native': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    export const View = host('View'), Text = host('Text'), ScrollView = host('ScrollView')
    export const Pressable = host('Pressable')
    export const Platform = { OS: 'ios' }
    export const StyleSheet = { create: styles => styles }
  `,
  'expo-status-bar': `export const StatusBar = () => null`,
  'react-native-safe-area-context': `export const useSafeAreaInsets = () => ({ top: 24, bottom: 20 })`,
  '@/components/AppButton': appButtonBoundary,
  '@expo/vector-icons': `export const Ionicons = () => null`,
  'expo-router': `
    const state = globalThis.__diagnosticsEntitlement
    export const router = {
      replace: route => state.routes.push(route),
      push: route => state.routes.push(route),
      back: () => {},
    }
  `,
  '@/contexts/AppContext': `
    const state = globalThis.__diagnosticsEntitlement
    export const useApp = () => ({
      ...state,
      loadAllWardrobeItems: async () => { state.loads++ },
    })
  `,
  '@/constants/colors': `export default new Proxy({}, { get: () => '#111111' })`,
  'react-native-reanimated': `
    import React from 'react'
    const View = ({ children, ...props }) => React.createElement('AnimatedView', props, children)
    const Animated = { View }
    export default Animated
    export const FadeInDown = { delay: () => ({ duration: () => null }) }
  `,
  'expo-linear-gradient': `
    import React from 'react'
    export const LinearGradient = ({ children, ...props }) => React.createElement('LinearGradient', props, children)
  `,
  '@/constants/wardrobeDiagnostics': `
    export const computeDiagnostics = () => ({
      grade: 'A', categoryStats: [], topColors: [], scenarioCoverage: [],
      versatileItems: [], gaps: [], neutralRatio: 0.5, paletteNote: '',
      totalItems: 0, overallScore: 0, interpretation: '', strongScenarios: 0,
      blueprintCompletion: 0, multiOccasionCount: 0, blueprintOwned: 0,
      blueprintTotal: 0,
    })
  `,
  '@/constants/wardrobeLabels': `export const wardrobeValueLabel = value => value`,
  '../lib/responsive': `export const rs = value => value`,
};

const plugin: Plugin = {
  name: 'diagnostics-entitlement-boundaries',
  setup(build) {
    build.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(modules, args.path)
        ? { path: args.path, namespace: 'diagnostics-mock' }
        : undefined);
    build.onLoad({ filter: /.*/, namespace: 'diagnostics-mock' }, args =>
      virtualMockModule(modules[args.path]));
  },
};

const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
const renderer = requireProject('react-test-renderer') as {
  create: (element: React.ReactElement) => MountedTree;
};
type Node = {
  children: Array<Node | string>;
  findAllByType: (type: string) => Node[];
};
type MountedTree = { root: Node; unmount: () => void };
const words = (node: Node | string): string =>
  typeof node === 'string' ? node : node.children.map(words).join('');

async function main() {
  const built = await build({
    entryPoints: ['app/diagnostics.tsx'],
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
  assert.ok(mod.exports.default, 'loaded the real Diagnostics route');

  const mount = async () => {
    let tree!: MountedTree;
    await React.act(async () => {
      tree = renderer.create(React.createElement(mod.exports.default!));
    });
    return tree;
  };
  const reset = (overrides: Partial<typeof state> = {}) => {
    Object.assign(state, {
      appReady: true, isLoading: false, isPremium: false,
      wardrobeItems: [], profile: {}, recommendationSlots: [],
      loads: 0, routes: [], ...overrides,
    });
  };

  reset({ appReady: false, isLoading: true });
  const booting = await mount();
  assert.deepEqual(state.routes, [], 'waits for the existing account/entitlement load');
  assert.equal(state.loads, 0, 'does not load diagnostics before access is known');
  assert.equal(booting.root.findAllByType('Text').length, 0, 'does not reveal data while access is unresolved');
  await React.act(async () => booting.unmount());

  reset();
  const free = await mount();
  assert.deepEqual(state.routes, ['/premium'], 'a Free deep link is redirected to the Premium screen');
  assert.equal(state.loads, 0, 'Free users do not trigger the diagnostics wardrobe load');
  assert.equal(free.root.findAllByType('Text').length, 0, 'Free users do not see diagnostics content');
  await React.act(async () => free.unmount());

  reset({ isPremium: true });
  const premium = await mount();
  assert.deepEqual(state.routes, [], 'Premium remains on Diagnostics');
  assert.equal(state.loads, 1, 'Premium diagnostics loads the wardrobe as before');
  assert.ok(
    premium.root.findAllByType('Text').some(node => words(node).includes('Deep Diagnostics')),
    'Premium sees the real Diagnostics screen',
  );
  await React.act(async () => premium.unmount());

  console.log('Mounted Diagnostics entitlement guard checks passed.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
