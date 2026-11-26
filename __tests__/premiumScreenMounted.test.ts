import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import React from 'react';
import { build, type Plugin } from 'esbuild';
import { virtualMockModule } from './helpers/virtualMockModule';
import { appButtonBoundary } from './helpers/appButtonBoundary';

type Plan = {
  plan: 'monthly' | 'annual';
  productId: string;
  localizedPrice: string;
  trialDescription: string | null;
  package: { product: { price: number; currencyCode: string } };
};
type ContextValue = {
  isPremium: boolean;
  isAuthenticated: boolean;
  authenticatedUserId: string | null;
  entitlementUnavailable: boolean;
  refreshPremiumEntitlement: () => Promise<boolean>;
};
const fixture = {
  availability: { available: true, reason: 'available' },
  plans: [] as Plan[],
  apiRequest: async (_method: string, _path: string): Promise<{ json: () => Promise<any> }> =>
    ({ json: async () => ({ ready: true }) }),
  getPlans: async (_userId: string) => [] as Plan[],
  purchase: async (_userId: string, _plan: string, _plans: Plan[]) => 'purchased' as 'purchased' | 'pending',
  restore: async (_userId: string) => {},
  customerCenter: async (_userId: string) => {},
  setIdentity: async (_userId: string) => {},
  refreshPremium: async () => false,
  signedInUserId: 'user-1' as string | null,
  platformOS: 'ios',
  routes: [] as string[],
  announcements: [] as string[],
  calls: [] as string[],
};
const TEST_PREMIUM_PREVIEW_ENABLED = false;
Object.assign(globalThis, { __premiumUi: fixture, __DEV__: true, IS_REACT_ACT_ENVIRONMENT: true });

const modules: Record<string, string> = {
  'react-native': `
    import React from 'react'
    const fixture = globalThis.__premiumUi
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    export const AccessibilityInfo = { announceForAccessibility: value => globalThis.__premiumUi.announcements.push(value) }
    export const StyleSheet = { create: styles => styles }
    export const Text = host('Text'), View = host('View'), ScrollView = host('ScrollView'), Pressable = host('Pressable')
    export const Platform = { get OS() { return fixture.platformOS } }
    export const Linking = {
      openURL: url => { fixture.calls.push('open-url:' + url); return Promise.resolve() },
    }
  `,
  'expo-status-bar': `export const StatusBar = () => null`,
  '@/components/SwipeToDismiss': `
    import React from 'react'
    export default ({ children, ...props }) => React.createElement('SwipeToDismiss', props, children)
  `,
  'react-native-safe-area-context': `export const useSafeAreaInsets = () => ({ top: 24, bottom: 20 })`,
  '@expo/vector-icons': `
    import React from 'react'
    export const Ionicons = props => React.createElement('Ionicons', props)
  `,
  'expo-router': `
    const fixture = globalThis.__premiumUi
    export const router = {
      push: route => fixture.routes.push(route),
      replace: route => fixture.routes.push(route),
      back: () => fixture.routes.push('back'),
    }
  `,
  '@/contexts/AppContext': `
    import React from 'react'
    const Context = React.createContext({})
    export const MockAppProvider = ({ value, children }) => React.createElement(Context.Provider, { value }, children)
    export const useApp = () => React.useContext(Context)
  `,
  'react-native-reanimated': `
    import React from 'react'
    const View = ({ children, ...props }) => React.createElement('AnimatedView', props, children)
    const Animated = { View }
    const chain = { delay: () => chain, duration: () => chain }
    export default Animated
    export const FadeInDown = chain
    export const useReducedMotion = () => false
  `,
  '@/lib/query-client': `
    const fixture = globalThis.__premiumUi
    export class ApiRequestError extends Error { constructor(message, status) { super(message); this.status = status } }
    export const authenticatedApiRequest = async (method, path) => {
      fixture.calls.push(method + ' ' + path)
      return fixture.apiRequest(method, path)
    }
  `,
  '@/lib/supabase': `
    const fixture = globalThis.__premiumUi
    export const supabase = { auth: {
      getSession: async () => ({
        data: { session: fixture.signedInUserId ? { user: { id: fixture.signedInUserId } } : null },
        error: null,
      }),
    } }
  `,
  '@/components/AppButton': appButtonBoundary,
  '@/constants/uiTokens': `
    export const UI_TOKENS = {
      color: {
        ink:'#0E1116', inkRaised:'#151A22', navy:'#101A2B', ivory:'#F6F2EA', sand:'#EDE6D9',
        champagne:'#CDB48E', gold:'#B8935A', bronze:'#7A5C2E', bordeaux:'#6E2433',
        errorOnDark:'#F2B8BF', text:'#14161B', body:'#2E3138', muted:'#5E5A52', border:'#B9B2A4',
      },
      type: { display:{ fontFamily:'CormorantGaramond_500Medium' }, ui:{ regular:'Inter_400Regular', medium:'Inter_500Medium', semibold:'Inter_600SemiBold' } },
      radius:{ button:16, card:20, cardLarge:24 },
    }
  `,
  '@/constants/checkLookConfig': `
    export const CHECK_LOOK_FREE_VERDICTS_PER_DAY = 5
    export const CHECK_LOOK_PREMIUM_VERDICTS_PER_DAY = 30
  `,
  '@/lib/revenuecat': `
    const fixture = globalThis.__premiumUi
    export class RevenueCatBillingError extends Error { constructor(category) { super(category); this.category = category } }
    export const getBillingErrorCategory = error => error?.category ?? 'failed'
    export const getBillingAvailability = () => { fixture.calls.push('billing-availability'); return fixture.availability }
    export const getBillingPlans = userId => { fixture.calls.push('get-plans:' + userId); return fixture.getPlans(userId) }
    export const purchaseBillingPlan = (userId, plan, plans) => {
      fixture.calls.push('purchase:' + userId + ':' + plan)
      return fixture.purchase(userId, plan, plans)
    }
    export const restoreBillingPurchases = userId => {
      fixture.calls.push('restore:' + userId)
      return fixture.restore(userId)
    }
    export const presentRevenueCatCustomerCenter = userId => {
      fixture.calls.push('customer-center:' + userId)
      return fixture.customerCenter(userId)
    }
    export const setRevenueCatIdentity = userId => { fixture.calls.push('set-identity:' + userId); return fixture.setIdentity(userId) }
  `,
};

const plugin: Plugin = {
  name: 'premium-screen-mounted-boundaries',
  setup(build) {
    build.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(modules, args.path)
        ? { path: args.path, namespace: 'premium-screen-mock' }
        : undefined);
    build.onLoad({ filter: /.*/, namespace: 'premium-screen-mock' }, args =>
      virtualMockModule(modules[args.path]));
  },
};

async function loadPremiumModule(previewEnabled = TEST_PREMIUM_PREVIEW_ENABLED) {
  const previewOverride: Plugin = {
    name: `premium-preview-${previewEnabled}`,
    setup(build) {
      build.onLoad({ filter: /[/\\]app[/\\]premium\.tsx$/ }, args => {
        const original = readFileSync(args.path, 'utf8');
        const contents = original.replace(
          /const PREMIUM_PREVIEW_ENABLED = (?:true|false);/,
          `const PREMIUM_PREVIEW_ENABLED = ${previewEnabled};`,
        );
        assert.match(original, /const PREMIUM_PREVIEW_ENABLED = (?:true|false);/,
          'test build finds the local preview constant');
        return { contents, loader: 'tsx' };
      });
    },
  };
  const providerBundle = await build({
    stdin: {
      contents: `export { default as Screen } from './app/premium'; export { MockAppProvider } from '@/contexts/AppContext';`,
      resolveDir: process.cwd(),
      loader: 'tsx',
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    plugins: [plugin, previewOverride],
    external: ['react', 'react/jsx-runtime'],
  });
  const mod = { exports: {} as {
    Screen?: React.ComponentType;
    MockAppProvider?: React.ComponentType<{ value: ContextValue; children?: React.ReactNode }>;
  } };
  new Function('require', 'module', 'exports', providerBundle.outputFiles[0].text)(
    requireProject, mod, mod.exports);
  assert.ok(mod.exports.Screen && mod.exports.MockAppProvider, 'loaded the actual Premium route and context wrapper');
  return { Screen: mod.exports.Screen!, Provider: mod.exports.MockAppProvider! };
}

type Node = {
  children: Array<Node | string>;
  props: Record<string, any>;
  findAllByType: (type: string) => Node[];
};
type MountedTree = { root: Node; update: (element: React.ReactElement) => void; unmount: () => void };
const requireProject = createRequire(path.join(process.cwd(), 'package.json'));
const renderer = requireProject('react-test-renderer') as {
  create: (element: React.ReactElement) => MountedTree;
};
const words = (node: Node | string): string =>
  typeof node === 'string' ? node : node.children.map(words).join('');
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };

function plan(planName: 'monthly' | 'annual', price: number, currencyCode = 'GBP'): Plan {
  return {
    plan: planName,
    productId: `amodka.${planName}`,
    localizedPrice: planName === 'monthly' ? '£10.00' : '£108.00',
    trialDescription: null,
    package: { product: { price, currencyCode } },
  };
}

async function main() {
  const { Screen, Provider } = await loadPremiumModule();
  const createTree = async (
    overrides: Partial<ContextValue> = {},
    setup: () => void = () => {},
    targetScreen: React.ComponentType = Screen,
    targetProvider: React.ComponentType<{ value: ContextValue; children?: React.ReactNode }> = Provider,
  ) => {
    fixture.availability = { available: true, reason: 'available' };
    fixture.plans = [plan('monthly', 10), plan('annual', 108)];
    fixture.apiRequest = async (method: string) =>
      ({ json: async () => method === 'GET' ? { ready: true } : {} });
    fixture.getPlans = async () => fixture.plans;
    fixture.purchase = async () => 'purchased';
    fixture.restore = async () => {};
    fixture.customerCenter = async () => {};
    fixture.setIdentity = async () => {};
    fixture.refreshPremium = async () => false;
    fixture.signedInUserId = 'user-1';
    fixture.platformOS = 'ios';
    fixture.routes.length = 0;
    fixture.announcements.length = 0;
    fixture.calls.length = 0;
    setup();
    const value: ContextValue = {
      isPremium: false,
      isAuthenticated: true,
      authenticatedUserId: 'user-1',
      entitlementUnavailable: false,
      refreshPremiumEntitlement: () => {
        fixture.calls.push('refresh-entitlement');
        return fixture.refreshPremium();
      },
      ...overrides,
    };
    const element = React.createElement(targetProvider, { value }, React.createElement(targetScreen));
    let tree!: MountedTree;
    await React.act(async () => { tree = renderer.create(element); await flush(); });
    return {
      tree,
      value,
      update: async (next: Partial<ContextValue>) => React.act(async () => {
        Object.assign(value, next);
        tree.update(React.createElement(targetProvider, { value }, React.createElement(targetScreen)));
        await flush();
      }),
      unmount: async () => React.act(async () => { tree.unmount(); }),
    };
  };
  const textNodes = (tree: MountedTree) => tree.root.findAllByType('Text');
  const allText = (tree: MountedTree) => textNodes(tree).map(words).join('\n');
  const button = (tree: MountedTree, label: string) => {
    const found = tree.root.findAllByType('Pressable').find(node =>
      node.props.accessibilityLabel === label || words(node).includes(label));
    assert.ok(found, `missing button ${label}`);
    return found!;
  };
  const buttonByTestId = (tree: MountedTree, testID: string) => {
    const found = tree.root.findAllByType('Pressable').find(node => node.props.testID === testID);
    assert.ok(found, `missing button ${testID}`);
    return found!;
  };
  const press = (tree: MountedTree, label: string) => React.act(async () => {
    await button(tree, label).props.onPress?.();
    await flush();
  });
  const unmount = async (tree: MountedTree) => React.act(async () => { tree.unmount(); });

  // Loading and ready plan states; plan prices, periods, savings and terms come from offerings.
  let releaseReadiness!: (value: { ready: boolean }) => void;
  const readiness = new Promise<{ ready: boolean }>(resolve => { releaseReadiness = resolve; });
  fixture.apiRequest = async () => ({ json: () => readiness });
  fixture.getPlans = async () => fixture.plans;
  let loadingTree!: MountedTree;
  const defaultValue: ContextValue = {
    isPremium: false, isAuthenticated: true, authenticatedUserId: 'user-1',
    entitlementUnavailable: false, refreshPremiumEntitlement: async () => false,
  };
  const providerElement = () => React.createElement(Provider, { value: defaultValue }, React.createElement(Screen));
  fixture.plans = [plan('monthly', 10), plan('annual', 108)];
  await React.act(async () => {
    loadingTree = renderer.create(providerElement());
    await flush();
  });
  assert.ok(allText(loadingTree).includes('Loading plans…'), 'loading offers exposes the disabled loading label');
  const loadingCta = buttonByTestId(loadingTree, 'premium-purchase');
  assert.equal(loadingCta.props.disabled, true);
  await React.act(async () => { releaseReadiness({ ready: true }); await flush(); });
  assert.ok(allText(loadingTree).includes('£10.00'));
  assert.ok(allText(loadingTree).includes('Save 10%'));
  assert.ok(textNodes(loadingTree).some(node => words(node) === 'Save 10%' &&
    node.props.accessibilityLabel === 'Save 10 percent'));
  assert.ok(allText(loadingTree).includes('Monthly · £10.00 per month'));
  const screenContainer = loadingTree.root.findAllByType('View')
    .find(node => node.props.testID === 'premium-screen-container');
  const planScroll = loadingTree.root.findAllByType('ScrollView')
    .find(node => node.props.testID === 'premium-plan-scroll');
  const stickyFooter = loadingTree.root.findAllByType('View')
    .find(node => node.props.testID === 'premium-sticky-footer');
  assert.ok(screenContainer && planScroll && stickyFooter);
  const directChildIds = screenContainer.children
    .filter((child): child is Node => typeof child !== 'string')
    .map(child => child.props.testID);
  assert.ok(directChildIds.indexOf('premium-plan-scroll') >= 0 &&
    directChildIds.indexOf('premium-plan-scroll') < directChildIds.indexOf('premium-sticky-footer'),
  'the Ready-state purchase footer remains outside the scrollable plans');
  const footerTextOrder = stickyFooter.findAllByType('Text').map(words);
  assert.ok(footerTextOrder.indexOf('Monthly · £10.00 per month') <
    footerTextOrder.indexOf('Continue with monthly Premium'));
  assert.ok(footerTextOrder.indexOf('Continue with monthly Premium') <
    footerTextOrder.indexOf('Privacy Policy'), 'the pinned purchase button stays above the legal links');
  assert.equal(planScroll.findAllByType('View').some(node =>
    node.props.testID === 'premium-sticky-footer'), false);
  assert.ok(!allText(loadingTree).includes('Mood Styling'));
  assert.ok(!allText(loadingTree).includes('Weather-aware styling'));
  assert.ok(!allText(loadingTree).includes('Jewellery pairing'));
  assert.ok(allText(loadingTree).includes('Auto-renews at £10.00 per month'));
  assert.ok(allText(loadingTree).includes('Monthly') && allText(loadingTree).includes('Annual'));
  const order = textNodes(loadingTree).map(words);
  assert.ok(order.indexOf('Continue with monthly Premium') < order.findIndex(value => value.startsWith('Auto-renews at')),
    'renewal terms appear beneath the purchase button');
  const radios = loadingTree.root.findAllByType('Pressable').filter(node => node.props.accessibilityRole === 'radio');
  assert.equal(radios.length, 2);
  const monthlyRadio = radios.find(node => node.props.accessibilityLabel.startsWith('Monthly'))!;
  assert.equal(monthlyRadio.props.accessibilityState.checked, true);
  assert.equal(monthlyRadio.findAllByType('Ionicons').length, 0,
    'the selected monthly plan shows its radio, without a duplicate check marker');
  const comparisonRows = loadingTree.root.findAllByType('View').filter(node => node.props.accessible === true);
  assert.equal(comparisonRows.length, 8);
  assert.ok(comparisonRows.every(node => String(node.props.accessibilityLabel).includes('Free') &&
    String(node.props.accessibilityLabel).includes('Premium')));
  const deepDiagnostics = comparisonRows.find(node =>
    node.props.accessibilityLabel.startsWith('Deep Diagnostics'))!;
  const deepDiagnosticsCells = deepDiagnostics.findAllByType('Text');
  assert.equal(words(deepDiagnosticsCells[1]), '—');
  assert.equal(deepDiagnosticsCells[1].props.accessibilityLabel, 'Not included');
  assert.ok(String(deepDiagnostics.props.accessibilityLabel).includes('Free Not included'));
  assert.ok(allText(loadingTree).includes('Adds more'), 'Blueprint keeps the current concise value');
  assert.ok(allText(loadingTree).includes('Adds 6 more'), 'Occasions keeps the current concise value');
  await React.act(async () => { radios.find(node => node.props.accessibilityLabel.startsWith('Annual'))!.props.onPress(); await flush(); });
  assert.ok(allText(loadingTree).includes('Continue with annual Premium'));
  assert.ok(allText(loadingTree).includes('Annual · £108.00 per year'));
  const close = loadingTree.root.findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === 'Close Premium');
  assert.equal(close?.props.style.width, 48);
  assert.equal(close?.props.style.height, 48);
  const details = [
    'Adds Interview, Wedding, Traditional, Travel, Resort and Night Out.',
    'Wardrobe health score, colour palette analysis, scenario coverage and priority gaps.',
    'Includes cost per wear.',
    'Close matches and shopping guidance.',
    'Learns which pieces you love together.',
  ];
  for (const detail of details) {
    assert.ok(allText(loadingTree).includes(detail), `rendered full-width sub-line: ${detail}`);
    assert.ok(comparisonRows.some(row => String(row.props.accessibilityLabel).includes(detail)),
      'combined spoken row includes its description');
  }
  const flattenStyle = (style: any): any => Array.isArray(style)
    ? Object.assign({}, ...style.filter(Boolean).map(flattenStyle))
    : style ?? {};
  for (const row of comparisonRows) {
    const texts = row.findAllByType('Text');
    const cells = texts.slice(0, 3);
    assert.ok(cells.every(cell => words(cell).trim().split(/\s+/).length <= 3),
      'comparison cells stay short');
    assert.ok(texts.every(text => flattenStyle(text.props.style).fontSize >= 13));
    assert.equal(flattenStyle(cells[0].props.style).fontSize, 15);
    assert.equal(flattenStyle(cells[0].props.style).width, '48%');
    assert.equal(flattenStyle(cells[1].props.style).width, '20%');
  }
  const privacy = loadingTree.root.findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === 'Privacy Policy');
  assert.equal(privacy?.props.style.minHeight, 48);
  const swipe = loadingTree.root.findAllByType('SwipeToDismiss')[0];
  assert.equal(swipe.props.backgroundColor, '#F6F2EA');
  assert.equal(swipe.props.handleColor, '#7A5C2E');
  assert.ok(!allText(loadingTree).includes('PREVIEW, not real'), 'preview is inert by default');
  await press(loadingTree, 'Privacy Policy');
  await press(loadingTree, 'Terms of Service');
  assert.deepEqual(fixture.routes, ['/privacy-policy', '/terms-of-service']);
  await unmount(loadingTree);

  // A below-threshold annual discount is never rounded up to five percent.
  const belowSavings = await createTree({}, () => {
    fixture.plans = [plan('monthly', 10), plan('annual', 115)];
  });
  assert.ok(!allText(belowSavings.tree).includes('Save '));
  await belowSavings.unmount();
  const differentCurrencies = await createTree({}, () => {
    fixture.plans = [plan('monthly', 10, 'GBP'), plan('annual', 108, 'USD')];
  });
  assert.ok(!allText(differentCurrencies.tree).includes('Save '),
    'savings are hidden when the two store prices use different currencies');
  await differentCurrencies.unmount();

  // Fallback and retry for billing readiness; no purchase CTA is shown.
  let readinessCalls = 0;
  const notReady = await createTree({}, () => {
    fixture.apiRequest = async method => ({
      json: async () => method === 'GET' ? { ready: ++readinessCalls > 1 } : {},
    });
  });
  assert.ok(allText(notReady.tree).includes('Premium can’t be reached right now.'));
  assert.ok(!allText(notReady.tree).includes('Continue with monthly Premium'));
  await press(notReady.tree, 'Check again');
  assert.ok(readinessCalls >= 2, 'Check again reruns the existing readiness check');
  assert.ok(allText(notReady.tree).includes('Continue with monthly Premium'));
  await notReady.unmount();

  // Offerings unavailable (store/network failure) shares the calm fallback.
  const unavailable = await createTree({}, () => {
    fixture.getPlans = async () => { throw Object.assign(new Error('network'), { category: 'network' }); };
  });
  assert.ok(allText(unavailable.tree).includes('Premium can’t be reached right now.'));
  assert.ok(!allText(unavailable.tree).includes('Continue with monthly Premium'));
  await unavailable.unmount();
  const noOffers = await createTree({}, () => {
    fixture.getPlans = async () => [];
  });
  assert.ok(allText(noOffers.tree).includes('Premium can’t be reached right now.'));
  assert.ok(!allText(noOffers.tree).includes('Continue with monthly Premium'));
  await noOffers.unmount();

  // Not signed in and Expo Go have explicit, non-purchase states.
  const signedOut = await createTree({
    isAuthenticated: false, authenticatedUserId: null,
  }, () => {
    fixture.signedInUserId = null;
  });
  assert.ok(allText(signedOut.tree).includes('Sign in to your Amodka account to subscribe or restore purchases.'));
  assert.ok(!allText(signedOut.tree).includes('Continue with monthly Premium'));
  assert.ok(allText(signedOut.tree).includes('Sign in'));
  await press(signedOut.tree, 'Sign in');
  assert.ok(fixture.routes.includes('/sign-in'));
  await signedOut.unmount();

  const expoGo = await createTree({}, () => {
    fixture.availability = { available: false, reason: 'expo_go' };
    fixture.getPlans = async () => { throw Object.assign(new Error('unavailable'), { category: 'unavailable' }); };
  });
  assert.ok(allText(expoGo.tree).includes('Purchases are available in a native development or store build, not Expo Go.'));
  assert.ok(!allText(expoGo.tree).includes('Continue with monthly Premium'));
  await expoGo.unmount();
  Object.assign(globalThis, { __DEV__: false });
  const expoGoProduction = await createTree({}, () => {
    fixture.availability = { available: false, reason: 'expo_go' };
    fixture.getPlans = async () => { throw Object.assign(new Error('unavailable'), { category: 'unavailable' }); };
  });
  assert.ok(!allText(expoGoProduction.tree).includes('not Expo Go'),
    'the Expo Go development note never appears in production builds');
  await expoGoProduction.unmount();
  Object.assign(globalThis, { __DEV__: true });

  // Purchase progress blocks duplicate presses; cancellation, pending, failure and verified results stay distinct.
  const purchaseProgress = await createTree();
  let finishPurchase!: (result: 'purchased' | 'pending') => void;
  const purchasePending = new Promise<'purchased' | 'pending'>(resolve => { finishPurchase = resolve; });
  fixture.purchase = async () => purchasePending;
  let purchaseAction!: Promise<void>;
  await React.act(async () => {
    purchaseAction = buttonByTestId(purchaseProgress.tree, 'premium-purchase').props.onPress();
    await flush();
  });
  assert.ok(allText(purchaseProgress.tree).includes('Your purchase is being processed securely.'));
  const busyButton = buttonByTestId(purchaseProgress.tree, 'premium-purchase');
  await React.act(async () => { await busyButton.props.onPress(); await flush(); });
  assert.equal(fixture.calls.filter(value => value === 'purchase:user-1:monthly').length, 1,
    'the busy purchase CTA ignores a second tap');
  const blockedPrivacy = purchaseProgress.tree.root.findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === 'Privacy Policy');
  assert.equal(blockedPrivacy?.props.disabled, true, 'other footer actions are disabled during purchase');
  assert.equal(buttonByTestId(purchaseProgress.tree, 'premium-restore').props.disabled, true,
    'restore is disabled during purchase');
  finishPurchase('purchased');
  fixture.refreshPremium = async () => true;
  await React.act(async () => { await purchaseAction; await flush(); });
  assert.ok(allText(purchaseProgress.tree).includes('Premium is active on your Amodka account.'));
  await purchaseProgress.update({ isPremium: true });
  assert.ok(allText(purchaseProgress.tree).includes('Premium is active'));
  assert.ok(!allText(purchaseProgress.tree).includes('£10.00'));
  assert.ok(allText(purchaseProgress.tree).includes('Manage or cancel in your App Store settings.'));
  const refreshesBeforeManage = fixture.calls.filter(value => value === 'refresh-entitlement').length;
  await press(purchaseProgress.tree, 'Manage subscription');
  assert.ok(fixture.calls.includes('customer-center:user-1'), 'Manage calls the existing Customer Center handler');
  assert.ok(fixture.calls.filter(value => value === 'refresh-entitlement').length > refreshesBeforeManage,
    'the entitlement is rechecked after the Customer Center closes');
  await purchaseProgress.unmount();

  for (const [category, platformOS, expectedStore, expectedUrl] of [
    ['unavailable', 'ios', 'App Store', 'https://apps.apple.com/account/subscriptions'],
    ['failed', 'android', 'Google Play', 'https://play.google.com/store/account/subscriptions'],
  ] as const) {
    const managementFallback = await createTree({ isPremium: true }, () => {
      fixture.platformOS = platformOS;
      fixture.customerCenter = async () => {
        throw Object.assign(new Error('Customer Center unavailable'), { category });
      };
    });
    assert.ok(allText(managementFallback.tree).includes(`Manage or cancel in your ${expectedStore} settings.`));
    await press(managementFallback.tree, 'Manage subscription');
    assert.ok(allText(managementFallback.tree).includes(
      'Subscription management is temporarily unavailable. Please try again later.',
    ));
    assert.ok(buttonByTestId(managementFallback.tree, 'premium-open-store-subscriptions'));
    await press(managementFallback.tree, 'Open store subscriptions');
    assert.ok(fixture.calls.includes(`open-url:${expectedUrl}`));
    await managementFallback.unmount();
  }

  const cancelled = await createTree();
  fixture.purchase = async () => { throw Object.assign(new Error('cancel'), { category: 'cancelled' }); };
  await press(cancelled.tree, 'Continue with monthly Premium');
  assert.ok(allText(cancelled.tree).includes('No charge was made.'));
  assert.ok(!allText(cancelled.tree).includes('Purchase cancelled.'));
  await cancelled.unmount();

  const pendingResult = await createTree();
  fixture.purchase = async () => 'pending';
  fixture.refreshPremium = async () => false;
  await press(pendingResult.tree, 'Continue with monthly Premium');
  assert.ok(allText(pendingResult.tree).includes('The store is still processing this purchase.'));
  await pendingResult.unmount();

  const failed = await createTree();
  fixture.purchase = async () => { throw Object.assign(new Error('failed'), { category: 'failed' }); };
  await press(failed.tree, 'Continue with monthly Premium');
  assert.ok(allText(failed.tree).includes('The purchase could not be completed. Please try again or restore an existing subscription.'));
  await failed.unmount();

  // Restore progress, not-yet-verified and successful paths call only their existing handlers.
  const restoring = await createTree();
  let finishRestore!: () => void;
  const restorePending = new Promise<void>(resolve => { finishRestore = resolve; });
  fixture.restore = async () => { await restorePending; };
  let refreshCount = 0;
  let finishRestoreCheck!: () => void;
  const restoreCheckFinished = new Promise<void>(resolve => { finishRestoreCheck = resolve; });
  fixture.refreshPremium = async () => {
    refreshCount += 1;
    if (refreshCount === 3) finishRestoreCheck();
    return false;
  };
  let restoreAction!: Promise<void>;
  await React.act(async () => {
    restoreAction = buttonByTestId(restoring.tree, 'premium-restore').props.onPress();
    await flush();
  });
  assert.ok(allText(restoring.tree).includes('Checking store purchases for this Amodka account…'));
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((callback: TimerHandler, delay?: number, ...args: unknown[]) => {
    if (delay === 1000 && typeof callback === 'function') {
      queueMicrotask(() => callback(...args));
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
    return originalSetTimeout(callback, delay, ...args);
  }) as typeof setTimeout;
  try {
    await React.act(async () => {
      finishRestore();
      await restoreCheckFinished;
      await restoreAction;
      await flush();
    });
  } finally {
    globalThis.setTimeout = originalSetTimeout;
  }
  assert.ok(fixture.calls.includes('restore:user-1'));
  assert.ok(allText(restoring.tree).includes('The store restore completed, but Amodka has not verified Premium access yet.'));
  await restoring.unmount();

  const restored = await createTree();
  fixture.restore = async () => { fixture.calls.push('restore:user-1'); };
  fixture.refreshPremium = async () => true;
  await press(restored.tree, 'Restore purchases');
  assert.ok(allText(restored.tree).includes('Your Premium subscription has been restored and verified.'));
  await restored.update({ isPremium: true });
  assert.ok(allText(restored.tree).includes('Premium is active'));
  assert.ok(!allText(restored.tree).includes('£10.00'));
  await restored.unmount();

  // Entitlement verification state offers the same existing refresh action.
  const entitlement = await createTree({ entitlementUnavailable: true });
  await press(entitlement.tree, 'Check again');
  assert.ok(fixture.calls.includes('refresh-entitlement'), 'entitlement Check again calls the existing refresh handler');
  assert.ok(allText(entitlement.tree).includes('We couldn’t verify your current access with Amodka.'));
  await entitlement.unmount();

  // Trial copy is supplied only by the current RevenueCat offering.
  const trial = await createTree({}, () => {
    fixture.plans = [
      { ...plan('monthly', 10), trialDescription: 'Free for 7 days' },
      plan('annual', 108),
    ];
  });
  assert.ok(allText(trial.tree).includes('Free for 7 days'));
  await trial.unmount();

  // Enable the local constant in memory only; exercise the real route's preview UI.
  const previewModule = await loadPremiumModule(true);
  const preview = await createTree({}, () => {
    fixture.availability = { available: false, reason: 'expo_go' };
    const forbidden = async () => { throw new Error('Preview called a real billing boundary'); };
    fixture.apiRequest = forbidden;
    fixture.getPlans = forbidden;
    fixture.setIdentity = forbidden;
    fixture.purchase = forbidden;
    fixture.restore = forbidden;
    fixture.customerCenter = forbidden;
    fixture.refreshPremium = forbidden;
  }, previewModule.Screen, previewModule.Provider);
  const states = [
    'Loading', 'Ready', 'Purchasing', 'Verified', 'Pending', 'Cancelled', 'Failed',
    'Restore busy', 'Restore not verified', 'Premium active', 'Fallback',
    'Not signed in', 'Entitlement unavailable',
  ];
  assert.ok(allText(preview.tree).includes('PREVIEW, not real'));
  for (const state of states) {
    await press(preview.tree, `Preview state: ${state}`);
    const selected = button(preview.tree, `Preview state: ${state}`);
    assert.equal(selected.props.accessibilityState.selected, true);
    if (state === 'Ready') {
      assert.ok(allText(preview.tree).includes('$0.00'));
      assert.ok(allText(preview.tree).includes('Save 33%'));
      assert.ok(textNodes(preview.tree).some(node => words(node) === 'Save 33%' &&
        node.props.accessibilityLabel === 'Save 33 percent'));
      assert.ok(allText(preview.tree).includes('Preview purchase — no charge'));
    } else if (state === 'Loading') {
      assert.ok(preview.tree.root.findAllByType('View').some(node =>
        node.props.accessibilityLabel === 'Loading subscription plans'));
    } else if (state === 'Premium active') {
      assert.ok(allText(preview.tree).includes('Premium is active'));
      await press(preview.tree, 'Manage subscription');
    } else if (state === 'Not signed in') {
      const signInCopy = 'Sign in to your Amodka account to subscribe or restore purchases.';
      assert.equal(allText(preview.tree).split(signInCopy).length - 1, 1,
        'the signed-out explanation appears only once');
    } else if (state === 'Entitlement unavailable' || state === 'Fallback') {
      await press(preview.tree, 'Check again');
    }
  }
  let releasePreviewPurchase!: () => void;
  const originalTimer = globalThis.setTimeout;
  globalThis.setTimeout = ((callback: TimerHandler, delay?: number, ...args: unknown[]) => {
    if (delay === 2000 && typeof callback === 'function') {
      releasePreviewPurchase = () => callback(...args);
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
    if (delay === 1200 && typeof callback === 'function') {
      queueMicrotask(() => callback(...args));
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
    return originalTimer(callback, delay, ...args);
  }) as typeof setTimeout;
  try {
    for (const outcome of ['Verified', 'Pending', 'Cancelled', 'Failed']) {
      await press(preview.tree, 'Preview state: Ready');
      const outcomeButton = preview.tree.root.findAllByType('Pressable').find(node =>
        !node.props.accessibilityLabel && words(node) === outcome);
      assert.ok(outcomeButton);
      await React.act(async () => { outcomeButton.props.onPress(); await flush(); });
      let action!: Promise<void>;
      await React.act(async () => {
        action = buttonByTestId(preview.tree, 'premium-purchase').props.onPress();
        await flush();
      });
      assert.equal(buttonByTestId(preview.tree, 'premium-purchase').props.accessibilityState.busy, true);
      await React.act(async () => { releasePreviewPurchase(); await action; await flush(); });
      assert.equal(button(preview.tree, `Preview state: ${outcome}`).props.accessibilityState.selected, true);
    }
    await press(preview.tree, 'Restore purchases');
    assert.equal(button(preview.tree, 'Preview state: Restore not verified').props.accessibilityState.selected, true);
  } finally {
    globalThis.setTimeout = originalTimer;
  }
  assert.equal(fixture.calls.length, 0, 'preview never invokes billing, readiness, management or entitlement mocks');
  assert.equal(preview.value.isPremium, false, 'preview never changes the real plan');
  await preview.unmount();

  Object.assign(globalThis, { __DEV__: false });
  const disabledInProduction = await createTree({}, () => {}, previewModule.Screen, previewModule.Provider);
  assert.ok(!allText(disabledInProduction.tree).includes('PREVIEW, not real'));
  assert.ok(allText(disabledInProduction.tree).includes('£10.00'));
  assert.ok(fixture.calls.includes('GET /api/user/billing/readiness'),
    'production keeps the real path even if the source constant is enabled');
  await disabledInProduction.unmount();
  Object.assign(globalThis, { __DEV__: true });

  const productionBundle = await build({
    stdin: { contents: readFileSync('app/premium.tsx', 'utf8').replace(
      'const PREMIUM_PREVIEW_ENABLED = false;', 'const PREMIUM_PREVIEW_ENABLED = true;'),
    resolveDir: path.join(process.cwd(), 'app'), loader: 'tsx' },
    bundle: true, write: false, minify: true, treeShaking: true,
    define: { __DEV__: 'false' }, format: 'cjs', platform: 'node',
    plugins: [plugin], external: ['react', 'react/jsx-runtime'],
  });
  const productionText = productionBundle.outputFiles[0].text;
  for (const marker of ['PREVIEW, not real', 'preview-monthly', 'Preview purchase — no charge',
    'Preview state:', 'Premium access has been verified for this preview.']) {
    assert.ok(!productionText.includes(marker), `production minifier removed ${marker}`);
  }

  console.log('Mounted Premium states, billing actions, pricing, accessibility and footer navigation checks passed.');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
