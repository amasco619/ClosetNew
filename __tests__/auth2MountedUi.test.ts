import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import React from 'react'
import { build, type Plugin } from 'esbuild'
import { virtualMockModule } from './helpers/virtualMockModule'
import { hydrateAccountProfile } from '../shared/profile-personalization'
import { appButtonBoundary } from './helpers/appButtonBoundary'

// Bundle the real screens, replacing only their native and external boundaries.
// Nothing in this test imports the live Supabase client or makes network calls.
const mocks = {
  params: {} as { code?: string; type?: string; error?: string },
  routes: [] as string[],
  stack: [] as string[],
  backHandlers: [] as Array<() => boolean>,
  keyboardListeners: [] as Array<{ event: string; callback: (payload?: any) => void }>,
  dismisses: 0,
  signInCalls: 0,
  arrivalCoverRequests: [] as Array<Record<string, unknown>>,
  arrivalEvents: [] as Array<{ event: string; details: Record<string, unknown> }>,
  screenOptions: [] as Array<Record<string, unknown>>,
  resetCalls: 0,
  resetError: null as Error | null,
  reducedMotion: false,
  hangerSequences: 0,
  platformOS: 'web',
  windowWidth: 390,
  windowHeight: 844,
  appState: {
    isAuthenticated: false,
    authenticatedUserId: null as string | null,
    isGuest: false,
    wardrobeTotalCount: 0,
    appReady: false,
    startupError: null,
    retryInitialization: () => {},
    profile: {} as Record<string, unknown>,
  },
  confirm: (_url: string): Promise<unknown> => Promise.resolve({}),
  recover: (_url: string): Promise<unknown> => Promise.resolve({}),
  signIn: (_email: string, _password: string): Promise<void> => Promise.resolve(),
  signUp: (_email: string, _password: string): Promise<void> => Promise.resolve(),
  signInWithGoogle: (): Promise<void> => Promise.resolve(),
  signInWithApple: (): Promise<void> => Promise.resolve(),
  getClaims: (): Promise<{ data: { claims?: unknown } | null; error: unknown }> =>
    Promise.resolve({ data: { claims: {} }, error: null }),
  update: (_password: string): Promise<void> => Promise.resolve(),
}
Object.assign(globalThis, {
  __auth2MountedMocks: mocks,
  IS_REACT_ACT_ENVIRONMENT: true,
  __DEV__: true,
})

const modules: Record<string, string> = {
  'react-native': `
    import React from 'react'
    const host = name => ({ children, ...props }) => React.createElement(name, props, children)
    export const View = host('View')
    export const Text = host('Text')
    export const TextInput = host('TextInput')
    export const TouchableOpacity = host('TouchableOpacity')
    export const Pressable = host('Pressable')
    export const ActivityIndicator = host('ActivityIndicator')
    export const KeyboardAvoidingView = host('KeyboardAvoidingView')
    export const ScrollView = host('ScrollView')
    export const AccessibilityInfo = { announceForAccessibility: () => {} }
    const m = globalThis.__auth2MountedMocks
    export const Keyboard = {
      addListener: (event, callback) => {
        const listener = { event, callback }
        m.keyboardListeners.push(listener)
        return { remove: () => { m.keyboardListeners = m.keyboardListeners.filter(item => item !== listener) } }
      },
    }
    export const Dimensions = { get: () => ({ width: m.windowWidth, height: m.windowHeight, fontScale: 1.3, scale: 1 }) }
    export const Platform = { get OS() { return m.platformOS } }
    export const BackHandler = {
      addEventListener: (_event, handler) => {
        m.backHandlers.push(handler)
        return { remove: () => { m.backHandlers = m.backHandlers.filter(item => item !== handler) } }
      },
    }
    export const StyleSheet = { create: styles => styles, absoluteFill: {} }
  `,
  '@/components/AppButton': appButtonBoundary,
  'expo-router': `
    const m = globalThis.__auth2MountedMocks
    export const router = {
      replace: path => {
        m.routes.push(path)
        if (m.stack.length) m.stack[m.stack.length - 1] = path
        else m.stack.push(path)
      },
      canDismiss: () => m.stack.length > 1,
      dismissAll: () => { m.dismisses++; m.stack.splice(1) },
      push: path => { m.stack.push(path) },
    }
    export const useLocalSearchParams = () => m.params
    export const useNavigation = () => ({
      setOptions: options => globalThis.__auth2MountedMocks.screenOptions.push(options),
    })
  `,
  'expo-status-bar': `export const StatusBar = () => null`,
  'expo-font': `export const isLoaded = () => false`,
  'expo-image': `import React from 'react'; export const Image = props => React.createElement('Image', props)`,
  'expo-linear-gradient': `import React from 'react'; export const LinearGradient = props => React.createElement('LinearGradient', props)`,
  'expo-blur': `import React from 'react'; export const BlurView = props => React.createElement('BlurView', props)`,
  'react-native-safe-area-context': `export const useSafeAreaInsets = () => ({ top: 24, bottom: 10 })`,
  'react-native-keyboard-controller': `
    import React from 'react'
    export const KeyboardAvoidingView = props => React.createElement('KeyboardControllerAvoidingView', props, props.children)
  `,
  'react-native-svg': `
    import React from 'react'
    const host = name => props => React.createElement(name, props)
    export default host('Svg')
    export const Circle = host('Circle')
    export const Path = host('Path')
    export const Line = host('Line')
    export const Ellipse = host('Ellipse')
    export const Rect = host('Rect')
  `,
  'expo-linking': `export const useLinkingURL = () => null`,
  'expo-splash-screen': `export const hideAsync = async () => {}`,
  'expo-haptics': `export const selectionAsync = async () => {}; export const impactAsync = async () => {}; export const ImpactFeedbackStyle = { Light: 'light' }`,
  '@expo/vector-icons': `export const Ionicons = () => null`,
  'react-native-reanimated': `
    import React from 'react'
    const View = props => React.createElement('AnimatedView', props)
    const Text = props => React.createElement('AnimatedText', props)
    const Animated = { View, Text }
    export default Animated
    export const FadeInDown = { delay: () => ({ duration: () => null }) }
    export const FadeIn = { duration: () => null }
    export const FadeInRight = { duration: () => null }
    export const FadeInUp = { delay: () => ({ duration: () => null }) }
    export const useSharedValue = value => ({ value })
    export const useAnimatedStyle = callback => callback()
    export const useReducedMotion = () => globalThis.__auth2MountedMocks.reducedMotion
    export const withRepeat = value => value
    export const withSequence = (...values) => {
      globalThis.__auth2MountedMocks.hangerSequences++
      return values.at(-1)
    }
    export const withTiming = (value, _config, callback) => {
      if (callback) callback(true)
      return value
    }
    export const runOnJS = callback => callback
    export const Easing = { in: value => value, inOut: value => value, out: value => value, quad: {}, ease: {}, cubic: {} }
    export const withSpring = value => value
  `,
  '../../lib/auth': `
    const m = globalThis.__auth2MountedMocks
    export const createEmailConfirmationSessionFromUrl = url => m.confirm(url)
    export const createPasswordRecoverySessionFromUrl = url => m.recover(url)
    export const updatePassword = password => m.update(password)
    export const validatePassword = password => password.length >= 8 ? null : 'Password too short.'
  `,
  '../lib/auth': `
    const m = globalThis.__auth2MountedMocks
    export const signInWithEmail = (email, password) => {
      m.signInCalls++
      return m.signIn(email, password)
    }
    export const signUpWithEmail = (email, password) => m.signUp(email, password)
    export const signInWithGoogle = () => m.signInWithGoogle()
    export const signInWithApple = () => m.signInWithApple()
    export const requestPasswordReset = _email => {
      m.resetCalls++
      return m.resetError ? Promise.reject(m.resetError) : Promise.resolve()
    }
    export const createSessionFromUrl = async () => {}
    export const isValidEmail = email => email.includes('@')
    export const validatePassword = password => password.length >= 8 ? null : 'Password too short.'
  `,
  '../lib/oauth-callback': `export const NATIVE_OAUTH_CALLBACK_URL = ''; export const isOAuthCallbackUrl = () => false`,
  '@/contexts/AppContext': `const m = globalThis.__auth2MountedMocks; export const useApp = () => m.appState`,
  '@/lib/arrivalCeremony': `
    const m = globalThis.__auth2MountedMocks
    export const arrivalSeenKey = () => 'arrival-seen'
    export const consumeFreshSignIn = () => false
    export const deferArrivalDestination = () => {}
    export const freshSignInTimestamp = () => null
    export const hasPendingFreshSignIn = () => false
    export const hideArrivalSplash = () => {}
    export const isArrivalCeremonyDue = () => false
    export const logArrival = (event, details = {}) => m.arrivalEvents.push({ event, details })
    export const markFreshSignIn = () => {}
    export const requestArrivalCover = request => {
      m.arrivalCoverRequests.push(request)
      return Promise.resolve()
    }
  `,
  '@/constants/colors': `export default new Proxy({}, { get: () => '#000000' })`,
  '@/components/AuthNotice': `export const AuthNotice = () => null`,
  '@/components/AmodkaErrorState': `export const AmodkaErrorState = () => null`,
  '@/shared/observability': `export const reportError = () => {}`,
  '@/lib/authErrors': `export const normalizeAuthError = error => ({ code: 'unknown', message: String(error) })`,
  '../assets/images/closet.jpg': `export default { uri: 'closet' }`,
  '../../assets/images/closet.jpg': `export default { uri: 'closet' }`,
  '../../lib/supabase': `
    const m = globalThis.__auth2MountedMocks
    export const supabase = { auth: { getClaims: () => m.getClaims() } }
  `,
  '@/constants/lifestyle': `export const LIFESTYLE_OPTIONS = []; export const LIFESTYLE_SCENARIOS = []`,
  '../lib/responsive': `export const rs = size => size`,
}

const boundaryMocks: Plugin = {
  name: 'auth2-mounted-boundaries',
  setup(build) {
    build.onResolve({ filter: /.*/ }, args =>
      Object.hasOwn(modules, args.path)
        ? { path: args.path, namespace: 'auth2-mock' }
        : undefined)
    build.onLoad({ filter: /.*/, namespace: 'auth2-mock' }, args =>
      virtualMockModule(modules[args.path]))
  },
}

const requireFromProject = createRequire(path.join(process.cwd(), 'package.json'))
const renderer = requireFromProject('react-test-renderer') as {
  create: (element: React.ReactElement) => MountedTree
}
type Node = {
  children: Array<Node | string>
  props: Record<string, any>
  findAllByType: (type: string) => Node[]
}
type MountedTree = {
  root: Node
  update: (element: React.ReactElement) => void
  unmount: () => void
}

async function screen(filename: 'confirm.tsx' | 'update-password.tsx') {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'app/auth', filename)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  })
  const mod: { exports: { default?: React.ComponentType } } = { exports: {} }
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports)
  assert.ok(mod.exports.default, `loaded ${filename}`)
  return mod.exports.default
}

async function signInScreen() {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'app/sign-in.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  })
  const mod: { exports: { default?: React.ComponentType } } = { exports: {} }
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports)
  assert.ok(mod.exports.default, 'loaded sign-in screen')
  return mod.exports.default
}

async function indexScreen() {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'app/index.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  })
  const mod: { exports: { default?: React.ComponentType } } = { exports: {} }
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports)
  assert.ok(mod.exports.default, 'loaded profile-based index route')
  return mod.exports.default
}

async function onboardingScreen() {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'app/onboarding.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  })
  const mod: { exports: { default?: React.ComponentType } } = { exports: {} }
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports)
  assert.ok(mod.exports.default, 'loaded onboarding screen')
  return mod.exports.default
}

async function forgotPasswordScreen() {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'app/forgot-password.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  })
  const mod: { exports: { default?: React.ComponentType } } = { exports: {} }
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports)
  assert.ok(mod.exports.default, 'loaded forgot-password screen')
  return mod.exports.default
}

async function homeGreetingScreen() {
  const built = await build({
    entryPoints: [path.join(process.cwd(), 'components/HomeGreeting.tsx')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    packages: 'external',
    plugins: [boundaryMocks],
  })
  const mod: { exports: { HomeGreeting?: React.ComponentType<{ name?: string | null }> } } = { exports: {} }
  new Function('require', 'module', 'exports', built.outputFiles[0].text)(
    requireFromProject, mod, mod.exports)
  assert.ok(mod.exports.HomeGreeting, 'loaded Home greeting')
  return mod.exports.HomeGreeting
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function reset(params: typeof mocks.params = {}) {
  mocks.params = params
  mocks.routes = []
  mocks.stack = []
  mocks.backHandlers = []
  mocks.keyboardListeners = []
  mocks.dismisses = 0
  mocks.signInCalls = 0
  mocks.arrivalCoverRequests = []
  mocks.arrivalEvents = []
  mocks.screenOptions = []
  mocks.resetCalls = 0
  mocks.resetError = null
  mocks.reducedMotion = false
  mocks.hangerSequences = 0
  mocks.platformOS = 'web'
  mocks.windowWidth = 390
  mocks.windowHeight = 844
  mocks.appState = {
    isAuthenticated: false,
    authenticatedUserId: null,
    isGuest: false,
    wardrobeTotalCount: 0,
    appReady: false,
    startupError: null,
    retryInitialization: () => {},
    profile: {},
  }
  mocks.confirm = async () => ({})
  mocks.recover = async () => ({})
  mocks.signIn = async () => {}
  mocks.signUp = async () => {}
  mocks.signInWithGoogle = async () => {}
  mocks.signInWithApple = async () => {}
  mocks.getClaims = async () => ({ data: { claims: {} }, error: null })
  mocks.update = async () => {}
}

async function mount(Component: React.ComponentType): Promise<MountedTree> {
  let tree!: MountedTree
  await React.act(async () => { tree = renderer.create(React.createElement(Component)) })
  return tree
}

async function unmount(tree: MountedTree) {
  await React.act(async () => tree.unmount())
}

function words(node: Node | string): string {
  return typeof node === 'string' ? node : node.children.map(words).join('')
}

function hasText(tree: MountedTree, text: string) {
  return tree.root.findAllByType('Text').some(node => words(node).includes(text))
}

function button(tree: MountedTree, label: string): Node {
  const found = tree.root.findAllByType('Pressable')
    .concat(tree.root.findAllByType('TouchableOpacity'))
    .find(node => words(node).includes(label))
  assert.ok(found, `button "${label}" is rendered`)
  return found
}

function accessibilityButton(tree: MountedTree, label: string): Node {
  const found = tree.root.findAllByType('Pressable')
    .concat(tree.root.findAllByType('TouchableOpacity'))
    .find(node => node.props.accessibilityLabel === label)
  assert.ok(found, `button with accessibility label "${label}" is rendered`)
  return found
}

function mergedStyle(value: unknown): Record<string, any> {
  const styles = Array.isArray(value) ? value : [value]
  return Object.assign({}, ...styles.filter(style => style && typeof style === 'object'))
}

function containsTestId(node: Node, testID: string): boolean {
  return node.props.testID === testID || node.children.some(child =>
    typeof child !== 'string' && containsTestId(child, testID))
}

function orderedTestIds(node: Node): string[] {
  const id = typeof node.props.testID === 'string' ? [node.props.testID] : []
  return id.concat(...node.children
    .filter((child): child is Node => typeof child !== 'string')
    .map(orderedTestIds))
}

async function main() {
  const [Confirm, UpdatePassword] = await Promise.all([
    screen('confirm.tsx'), screen('update-password.tsx'),
  ])
  const ForgotPassword = await forgotPasswordScreen()
  const Index = await indexScreen()
  const Onboarding = await onboardingScreen()
  {
    reset({ code: 'confirmation-code', type: 'signup' })
    const pending = deferred<unknown>()
    let passedUrl = ''
    mocks.confirm = url => { passedUrl = url; return pending.promise }
    const tree = await mount(Confirm)
    assert.ok(hasText(tree, 'Confirming your email...'))
    assert.deepEqual(mocks.routes, [])
    assert.ok(passedUrl.includes('code=confirmation-code'))
    await React.act(async () => pending.resolve({ session: {} }))
    assert.deepEqual(mocks.routes, ['/'], 'confirmed session hands off to app index')
    await unmount(tree)
  }

  for (const failure of ['expired code', 'exchange failed']) {
    reset({ code: 'invalid-code' })
    mocks.confirm = async () => { throw new Error(failure) }
    const tree = await mount(Confirm)
    assert.ok(hasText(tree, 'This confirmation link is invalid or has expired.'))
    assert.ok(!hasText(tree, failure), 'provider detail is not displayed')
    assert.deepEqual(mocks.routes, [])
    await React.act(async () => button(tree, 'Back to sign in').props.onPress())
    assert.deepEqual(mocks.routes, ['/sign-in'])
    await unmount(tree)
  }

  {
    reset({ code: 'recovery-code', type: 'recovery' })
    const exchange = deferred<unknown>()
    const claims = deferred<{ data: { claims?: unknown } | null; error: unknown }>()
    let updateCalls = 0
    mocks.recover = () => exchange.promise
    mocks.getClaims = () => claims.promise
    mocks.update = async () => { updateCalls++ }
    const tree = await mount(UpdatePassword)
    assert.ok(hasText(tree, 'Checking your recovery link...'))
    assert.equal(tree.root.findAllByType('TextInput').length, 0, 'form cannot submit before exchange')
    await React.act(async () => exchange.resolve({ session: {} }))
    assert.equal(tree.root.findAllByType('TextInput').length, 0, 'form waits for claims too')
    assert.equal(updateCalls, 0)
    await React.act(async () => claims.resolve({ data: { claims: { sub: 'test-user' } }, error: null }))
    assert.ok(hasText(tree, 'Set a new password'))
    assert.equal(tree.root.findAllByType('TextInput').length, 2)
    await unmount(tree)
  }

  for (const claimsResult of [
    { data: null, error: null },
    { data: { claims: undefined }, error: new Error('invalid claims') },
  ]) {
    reset({ code: 'bad-claims' })
    mocks.getClaims = async () => claimsResult
    const tree = await mount(UpdatePassword)
    assert.ok(hasText(tree, 'Recovery link unavailable'))
    assert.equal(tree.root.findAllByType('TextInput').length, 0)
    await unmount(tree)
  }

  for (const failure of ['expired link', 'invalid link']) {
    reset({ code: 'expired-recovery-code', type: 'recovery', error: failure })
    mocks.stack = ['/(tabs)', '/auth/update-password']
    const tree = await mount(UpdatePassword)
    assert.ok(hasText(tree, 'Recovery link unavailable'))
    assert.ok(hasText(tree, 'This password recovery link is invalid or has expired.'))
    assert.equal(mocks.backHandlers.length, 1, 'failed recovery intercepts Android Back')
    await React.act(async () => {
      assert.equal(mocks.backHandlers[0](), true)
    })
    assert.deepEqual(mocks.stack, ['/sign-in'], 'Android Back cannot return to authenticated routes')
    assert.equal(mocks.dismisses, 1, 'history is dismissed when the stack has a prior route')
    await unmount(tree)
  }

  {
    reset({ code: 'expired-recovery-code', type: 'recovery', error: 'expired link' })
    mocks.stack = ['/auth/update-password']
    const tree = await mount(UpdatePassword)
    await React.act(async () => {
      assert.equal(mocks.backHandlers[0](), true)
    })
    assert.deepEqual(mocks.stack, ['/sign-in'], 'single-route recovery replaces directly with sign-in')
    assert.equal(mocks.dismisses, 0, 'single-route recovery does not dispatch POP_TO_TOP')
    await unmount(tree)
  }

  {
    reset()
    mocks.stack = ['/(tabs)', '/auth/update-password']
    const tree = await mount(UpdatePassword)
    await React.act(async () => button(tree, 'Request another link').props.onPress())
    assert.deepEqual(mocks.stack, ['/forgot-password'], 'requesting another link clears private history')
    assert.equal(mocks.dismisses, 1, 'requesting another link dismisses when history exists')
    await unmount(tree)

    reset()
    mocks.stack = ['/(tabs)', '/forgot-password']
    const forgotTree = await mount(ForgotPassword)
    assert.equal(mocks.backHandlers.length, 1, 'forgot-password intercepts Android Back')
    await React.act(async () => {
      assert.equal(mocks.backHandlers[0](), true)
    })
    assert.deepEqual(mocks.stack, ['/sign-in'], 'Android Back from recovery cannot reveal private routes')
    assert.equal(mocks.dismisses, 1, 'forgot-password Back dismisses when history exists')
    await unmount(forgotTree)
  }

  {
    reset()
    mocks.stack = ['/forgot-password']
    const tree = await mount(ForgotPassword)
    await React.act(async () => {
      accessibilityButton(tree, 'Back').props.onPress()
    })
    assert.deepEqual(mocks.stack, ['/sign-in'], 'forgot-password back button replaces a sole route')
    assert.equal(mocks.dismisses, 0, 'forgot-password back button skips POP_TO_TOP on a sole route')
    await unmount(tree)

    reset()
    mocks.stack = ['/forgot-password']
    const hardwareBackTree = await mount(ForgotPassword)
    await React.act(async () => {
      assert.equal(mocks.backHandlers[0](), true)
    })
    assert.deepEqual(mocks.stack, ['/sign-in'], 'forgot-password Android Back replaces a sole route')
    assert.equal(mocks.dismisses, 0, 'forgot-password Android Back skips POP_TO_TOP on a sole route')
    await unmount(hardwareBackTree)
  }

  {
    reset()
    mocks.stack = ['/auth/update-password']
    let exchangeCalls = 0
    mocks.recover = async () => { exchangeCalls++; return {} }
    const tree = await mount(UpdatePassword)
    assert.ok(hasText(tree, 'Recovery link unavailable'))
    assert.equal(exchangeCalls, 0, 'missing code is rejected before exchange')
    await React.act(async () => button(tree, 'Request another link').props.onPress())
    assert.deepEqual(mocks.stack, ['/forgot-password'])
    assert.equal(mocks.dismisses, 0, 'requesting another link from a sole route skips POP_TO_TOP')
    await unmount(tree)
  }

  for (const outcome of ['failure', 'success', 'reduced-success']) {
    reset({ code: 'valid-recovery-code' })
    mocks.reducedMotion = outcome === 'reduced-success'
    const tree = await mount(UpdatePassword)
    const [password, confirmation] = tree.root.findAllByType('TextInput')
    await React.act(async () => {
      password.props.onChangeText('ValidPass1')
      confirmation.props.onChangeText('ValidPass1')
    })
    assert.ok(hasText(tree, 'At least 8 characters'), 'update-password screen shows live password rules')
    assert.ok(hasText(tree, 'One uppercase letter'))
    assert.ok(hasText(tree, 'One number'))
    const pending = deferred<void>()
    let submittedPassword = ''
    mocks.update = value => { submittedPassword = value; return pending.promise }
    const submit = button(tree, 'Update password')
    await React.act(async () => { submit.props.onPress() })
    assert.equal(submittedPassword, 'ValidPass1')
    assert.equal(submit.props.disabled, true)
    if (outcome === 'failure') {
      await React.act(async () => pending.reject(new Error('[updatePassword] Password could not be updated. Please try again.')))
      assert.ok(hasText(tree, 'Password could not be updated. Please try again.'))
      assert.ok(hasText(tree, 'Set a new password'))
      assert.deepEqual(mocks.routes, [])
      assert.equal(tree.root.findAllByType('View').filter(node => node.props.testID === 'password-updated-hanger').length, 0)
    } else {
      await React.act(async () => pending.resolve())
      assert.ok(hasText(tree, 'Password updated'))
      assert.equal(tree.root.findAllByType('View').filter(node => node.props.testID === 'password-updated-hanger').length, 1,
        'the hanger is rendered only in the successful state')
      assert.equal(mocks.hangerSequences, mocks.reducedMotion ? 0 : 1, 'reduced motion keeps the success hanger static')
      await React.act(async () => button(tree, 'Go to my wardrobe').props.onPress())
      assert.deepEqual(mocks.routes, ['/(tabs)'])
    }
    await unmount(tree)
  }

  for (const method of ['email', 'google', 'apple'] as const) {
    reset()
    mocks.stack = ['/welcome', '/sign-in']
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    if (method === 'email') {
      const [email, password] = tree.root.findAllByType('TextInput')
      await React.act(async () => {
        email.props.onChangeText('user@example.com')
        password.props.onChangeText('ValidPass1')
      })
      const submit = tree.root.findAllByType('TouchableOpacity')
        .filter(node => words(node).trim() === 'Sign in')
        .pop()
      assert.ok(submit, 'email sign-in button is rendered')
      await React.act(async () => submit.props.onPress())
      assert.equal(mocks.signInCalls, 1, 'submits credentials before profile hydration')
    } else {
      const provider = method === 'google' ? 'Google' : 'Apple'
      await React.act(async () => button(tree, provider).props.onPress())
    }

    assert.deepEqual(mocks.routes, [], `${method} sign-in waits for profile hydration`)
    assert.equal(mocks.dismisses, 0)
    assert.deepEqual(mocks.stack, ['/welcome', '/sign-in'])

    await React.act(async () => {
      mocks.appState.isAuthenticated = true
      tree.update(React.createElement(SignIn))
    })
    assert.deepEqual(mocks.routes, ['/'])
    assert.equal(mocks.dismisses, 1, 'clears routes before entering the authenticated index')
    assert.deepEqual(mocks.stack, ['/'], `Android Back cannot reveal sign-in after ${method} auth`)
    await unmount(tree)
  }

  reset()
  mocks.stack = ['/sign-in']
  {
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    const submit = tree.root.findAllByType('TouchableOpacity')
      .find(node => node.props.testID === 'sign-in-submit')
    assert.ok(submit)
    assert.equal(submit.props.successHoldMs, 400)
    assert.equal(submit.props.holdSuccessUntilUnmount, true)
    const [email, password] = tree.root.findAllByType('TextInput')
      .filter(node => node.props.testID === 'sign-in-email' || node.props.testID === 'sign-in-password')
    await React.act(async () => {
      email.props.onChangeText('user@example.com')
      password.props.onChangeText('ValidPass1')
    })
    await React.act(async () => submit.props.onPress())
    await React.act(async () => {
      mocks.appState = {
        ...mocks.appState,
        isAuthenticated: true,
        authenticatedUserId: 'account-a',
        profile: {
          name: 'Aisha',
          bodyType: 'hourglass',
          eyeColor: 'brown',
          skinTone: 'medium',
          undertone: 'warm',
          styleGoalPrimary: 'classic',
          onboardingComplete: true,
        },
      }
      tree.update(React.createElement(SignIn))
    })
    assert.deepEqual(mocks.routes, ['/(tabs)'])
    assert.deepEqual(mocks.arrivalCoverRequests, [], 'a non-ceremony sign-in navigates without requesting a cover')
    assert.equal(mocks.screenOptions.at(-1)?.animation, 'fade')
    assert.equal(mocks.screenOptions.at(-1)?.animationDuration, 150)
    assert.ok(mocks.arrivalEvents.some(entry => entry.event === 'cover-skipped'
      && entry.details.reason === 'not-due'))
    const replace = mocks.arrivalEvents.find(entry => entry.event === 'router-replace')
    assert.equal(typeof replace?.details.msSinceAuthSuccess, 'number')
    await unmount(tree)
  }

  reset()
  mocks.reducedMotion = true
  mocks.stack = ['/sign-in']
  mocks.appState = {
    ...mocks.appState,
    isAuthenticated: true,
    authenticatedUserId: 'account-a',
    profile: {
      name: 'Aisha',
      bodyType: 'hourglass',
      eyeColor: 'brown',
      skinTone: 'medium',
      undertone: 'warm',
      styleGoalPrimary: 'classic',
      onboardingComplete: true,
    },
  }
  {
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    assert.deepEqual(mocks.screenOptions.at(-1), { animation: 'none', animationDuration: 0 })
    assert.deepEqual(mocks.routes, ['/(tabs)'])
    await unmount(tree)
  }

  reset()
  mocks.stack = ['/sign-in']
  mocks.appState = {
    ...mocks.appState,
    isAuthenticated: true,
    authenticatedUserId: 'account-a',
    profile: {
      name: 'Aisha',
      bodyType: 'hourglass',
      eyeColor: 'brown',
      skinTone: 'medium',
      undertone: 'warm',
      styleGoalPrimary: 'classic',
      onboardingComplete: true,
    },
  }
  {
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    assert.deepEqual(mocks.routes, ['/(tabs)'])
    assert.deepEqual(mocks.arrivalCoverRequests, [], 'a restored session does not wait for cover or Home paint')
    assert.ok(mocks.arrivalEvents.some(entry => entry.event === 'cover-skipped'
      && entry.details.source === 'restore'))
    await unmount(tree)
  }

  reset()
  mocks.stack = ['/sign-in']
  {
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    const [email, password] = tree.root.findAllByType('TextInput')
    await React.act(async () => {
      email.props.onChangeText('user@example.com')
      password.props.onChangeText('ValidPass1')
    })
    const submit = tree.root.findAllByType('TouchableOpacity')
      .filter(node => words(node).trim() === 'Sign in')
      .pop()
    assert.ok(submit, 'email sign-in button is rendered for a single-route stack')
    await React.act(async () => submit.props.onPress())
    await React.act(async () => {
      mocks.appState.isAuthenticated = true
      tree.update(React.createElement(SignIn))
    })
    assert.deepEqual(mocks.routes, ['/'])
    assert.equal(mocks.dismisses, 0, 'does not dispatch POP_TO_TOP when sign-in is the only route')
    assert.deepEqual(mocks.stack, ['/'], 'replaces the sole sign-in route with the authenticated index')
    await unmount(tree)
  }

  for (const [method, providerName] of [
    ['google', 'Google Provider'],
    ['apple', 'Apple Provider'],
  ] as const) {
    reset()
    mocks.platformOS = 'android'
    mocks.stack = ['/welcome', '/sign-in']
    const SignIn = await signInScreen()
    const signInTree = await mount(SignIn)
    const provider = method === 'google' ? 'Google' : 'Apple'
    await React.act(async () => button(signInTree, provider).props.onPress())
    await React.act(async () => {
      mocks.appState = {
        ...mocks.appState,
        isAuthenticated: true,
        appReady: true,
        profile: hydrateAccountProfile({ name: null }, providerName) as unknown as Record<string, unknown>,
      }
      signInTree.update(React.createElement(SignIn))
    })
    const indexTree = await mount(Index)
    assert.deepEqual(mocks.routes, ['/', '/onboarding'], `${provider} opens onboarding`)
    const onboardingTree = await mount(Onboarding)
    await React.act(async () => onboardingTree.root.findAllByType('Pressable')[0].props.onPress())
    const nameInput = onboardingTree.root.findAllByType('TextInput')[0]
    assert.equal(nameInput.props.value, providerName, `${provider} name is prefilled in onboarding`)
    await unmount(onboardingTree)
    await unmount(indexTree)
    await unmount(signInTree)
  }

  {
    reset()
    mocks.platformOS = 'android'
    mocks.windowHeight = 640
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    const initialIds = orderedTestIds(tree.root)
    assert.ok(initialIds.indexOf('sign-in-submit') < initialIds.indexOf('sign-in-google'))
    assert.ok(initialIds.indexOf('sign-in-google') < initialIds.indexOf('sign-in-apple'), 'social actions follow the sticky submit CTA')
    const activeTab = tree.root.findAllByType('Pressable').find(node => node.props.testID === 'sign-in-tab-sign-in')
    assert.ok(
      Array.isArray(activeTab?.props.buttonStyle) &&
        activeTab.props.buttonStyle.some((style: Record<string, unknown>) =>
          style?.borderBottomWidth === 2 && style?.borderBottomColor === '#CDB48E'),
      'active tab underline is a two-pixel champagne border on the tab button root',
    )
    const backControls = tree.root.findAllByType('Pressable').filter(node => node.props.testID === 'sign-in-back')
    assert.equal(backControls.length, 1, 'sign-in renders exactly one back control')
    assert.equal(backControls[0].props.accessibilityLabel, 'Back')
    const backStyle = mergedStyle(backControls[0].props.style)
    assert.deepEqual(
      { left: backStyle.left, top: backStyle.top, width: backStyle.width, height: backStyle.height, borderRadius: backStyle.borderRadius },
      { left: 16, top: 32, width: 44, height: 44, borderRadius: 22 },
      'sign-in back control is a 44 dp circle at safe-area top plus 8 dp',
    )
    assert.equal(backStyle.backgroundColor, 'rgba(14,17,22,0.4)')
    const headingViews = tree.root.findAllByType('View').filter(node => words(node).includes('Welcome back.'))
    assert.ok(headingViews.some(node => !containsTestId(node, 'sign-in-back')), 'back control is outside the heading container')
    await React.act(async () => accessibilityButton(tree, 'Create account tab').props.onPress())
    assert.equal(tree.root.findAllByType('Pressable').filter(node => node.props.testID === 'sign-in-back').length, 1, 'sign-up tab still has one back control')
    await React.act(async () => accessibilityButton(tree, 'Sign in tab').props.onPress())
    const keyboardAvoiders = tree.root.findAllByType('KeyboardControllerAvoidingView')
    assert.equal(keyboardAvoiders.length, 1, 'sign-in uses exactly one keyboard-controller adjustment')
    assert.equal(keyboardAvoiders[0].props.behavior, 'padding')
    assert.equal(keyboardAvoiders[0].props.keyboardVerticalOffset, 0)
    assert.equal(tree.root.findAllByType('KeyboardAvoidingView').length, 0, 'native KeyboardAvoidingView is not nested')
    const footer = tree.root.findAllByType('View').find(node => node.props.testID === 'sign-in-sticky-footer')
    assert.ok(footer?.props.onLayout, 'sticky footer reports its measured layout')
    footer.props.onLayout({ nativeEvent: { layout: { y: 284, height: 76 } } })
    const scroll = tree.root.findAllByType('ScrollView')[0]
    assert.equal(mergedStyle(scroll.props.contentContainerStyle).paddingBottom, 14)
    const [email] = tree.root.findAllByType('TextInput')
    const originalInfo = console.info
    const debugLogs: unknown[][] = []
    console.info = ((...args: unknown[]) => { debugLogs.push(args) }) as typeof console.info
    const keyboardEvent = { endCoordinates: { height: 280 } }
    const showListeners = mocks.keyboardListeners.filter(item => item.event === 'keyboardDidShow')
    const stateListener = showListeners.find(item => item.callback.length === 0)
    const debugListener = showListeners.find(item => item.callback.length > 0)
    assert.ok(stateListener && debugListener, 'keyboard show has one UI listener and one development diagnostic')
    await React.act(async () => {
      email.props.onFocus()
      stateListener.callback(keyboardEvent)
    })
    footer.props.onLayout({ nativeEvent: { layout: { y: 284, height: 76 } } })
    await React.act(async () => debugListener.callback(keyboardEvent))
    console.info = originalInfo
    assert.equal(mergedStyle(scroll.props.contentContainerStyle).paddingBottom, 76, 'keyboard show reserves exactly the footer height for scrolling')
    assert.ok(hasText(tree, 'Sign in'), 'sign-in CTA remains visible with the email keyboard open')
    assert.ok(hasText(tree, 'name@example.com') || email.props.placeholder === 'name@example.com')
    assert.ok(!hasText(tree, 'or continue with'), 'social actions are hidden while the keyboard is open')
    assert.equal(tree.root.findAllByType('Pressable').filter(node => node.props.testID === 'sign-in-back').length, 1, 'collapsed hero still has one back control')
    assert.ok(!hasText(tree, 'Welcome back.'), 'collapsed hero removes the heading below the back control')
    assert.deepEqual(debugLogs, [[
      '[auth-keyboard]',
      { windowHeight: 640, keyboardHeight: 280, footerOffset: 280 },
    ]], 'development log reports window, keyboard and measured footer offsets')
    await React.act(async () => {
      for (const listener of mocks.keyboardListeners.filter(item => item.event === 'keyboardDidHide')) listener.callback()
    })
    assert.equal(mergedStyle(scroll.props.contentContainerStyle).paddingBottom, 14, 'keyboard hide removes the temporary footer scroll space')
    await React.act(async () => email.props.onChangeText('kept@example.com'))
    await React.act(async () => button(tree, 'Create account').props.onPress())
    assert.equal(tree.root.findAllByType('TextInput')[0].props.value, 'kept@example.com', 'email survives tab changes')
    const [, password] = tree.root.findAllByType('TextInput')
    await React.act(async () => {
      password.props.onFocus()
      password.props.onChangeText('Wardrobe1')
    })
    assert.ok(hasText(tree, 'At least 8 characters'))
    assert.ok(hasText(tree, 'One uppercase letter'))
    assert.ok(hasText(tree, 'One number'))
    const metTicks = tree.root.findAllByType('View').filter(node =>
      Array.isArray(node.props.style)
        ? node.props.style.some((style: Record<string, unknown>) => style?.backgroundColor === '#CDB48E')
        : node.props.style?.backgroundColor === '#CDB48E')
    assert.ok(metTicks.length >= 3, 'all password rule rings fill when their live requirements are met')
    const terms = tree.root.findAllByType('Text').find(node => words(node).trim() === 'Terms of Service')
    const privacy = tree.root.findAllByType('Text').find(node => words(node).trim() === 'Privacy Policy')
    assert.ok(terms?.props.onPress && privacy?.props.onPress, 'both agreement links are interactive')
    await React.act(async () => {
      terms?.props.onPress()
      privacy?.props.onPress()
    })
    assert.deepEqual(mocks.stack, ['/terms-of-service', '/privacy-policy'])
    await React.act(async () => {
      password.props.onFocus()
      for (const listener of mocks.keyboardListeners.filter(item => item.event === 'keyboardDidShow')) {
        listener.callback({ endCoordinates: { height: 280 } })
      }
    })
    assert.equal(tree.root.findAllByType('TextInput')[0].props.value, 'kept@example.com', 'keyboard presentation preserves the email value')
    assert.ok(hasText(tree, 'Password'))
    assert.ok(hasText(tree, 'At least 8 characters'))
    assert.ok(hasText(tree, 'Create account'), 'sticky create-account CTA remains visible with the keyboard')
    assert.ok(!hasText(tree, 'or continue with'), 'social actions stay out of the keyboard viewport')
    assert.ok(!hasText(tree, 'Terms of Service'), 'legal copy stays out of the keyboard viewport')
    assert.ok(!tree.root.findAllByType('Pressable').some(node => node.props.testID === 'sign-in-tab-sign-in'), 'tabs collapse out of the keyboard viewport')
    await unmount(tree)
  }

  for (const width of [360, 411]) {
    reset()
    mocks.windowWidth = width
    const SignIn = await signInScreen()
    const tree = await mount(SignIn)
    const google = button(tree, 'Google')
    const apple = button(tree, 'Apple')
    const googleWrap = mergedStyle(google.props.style)
    const appleWrap = mergedStyle(apple.props.style)
    assert.equal(googleWrap.flex, 1)
    assert.equal(appleWrap.flex, 1)
    assert.equal(googleWrap.flex, appleWrap.flex, `social wrappers share width at ${width} dp`)
    for (const social of [google, apple]) {
      const control = mergedStyle(social.props.buttonStyle)
      assert.equal(control.width, '100%')
      assert.equal(control.height, 52)
      assert.ok(
        social.findAllByType('Text').some(label => label.props.allowFontScaling !== false),
        'social label keeps system font scaling',
      )
    }
    const socialRow = tree.root.findAllByType('View').find(node => {
      const style = mergedStyle(node.props.style)
      return style.flexDirection === 'row' && style.gap === 12
    })
    assert.ok(socialRow, `social row fills its field-padded layout at ${width} dp`)
    await unmount(tree)
  }

  for (const outcome of ['failure', 'success'] as const) {
    reset()
    const ForgotPassword = await forgotPasswordScreen()
    const tree = await mount(ForgotPassword)
    const forgotBack = tree.root.findAllByType('Pressable').filter(node => node.props.testID === 'forgot-password-back')
    assert.equal(forgotBack.length, 1, 'forgot-password form renders exactly one back control')
    assert.equal(forgotBack[0].props.accessibilityLabel, 'Back')
    const forgotBackStyle = mergedStyle(forgotBack[0].props.style)
    assert.deepEqual(
      { left: forgotBackStyle.left, top: forgotBackStyle.top, width: forgotBackStyle.width, height: forgotBackStyle.height, borderRadius: forgotBackStyle.borderRadius },
      { left: 16, top: 32, width: 44, height: 44, borderRadius: 22 },
    )
    const forgotHero = tree.root.findAllByType('View').find(node => mergedStyle(node.props.style).height === 224)
    assert.ok(forgotHero && containsTestId(forgotHero, 'forgot-password-back'), 'forgot back control is a hero sibling of the heading')
    const resetHeadingViews = tree.root.findAllByType('View').filter(node => words(node).includes('Reset your password'))
    assert.ok(resetHeadingViews.some(node => !containsTestId(node, 'forgot-password-back')), 'forgot back control does not share the heading container')
    const keyboardAvoider = tree.root.findAllByType('KeyboardControllerAvoidingView')
    assert.equal(keyboardAvoider.length, 1)
    assert.equal(keyboardAvoider[0].props.behavior, 'padding')
    assert.equal(tree.root.findAllByType('KeyboardAvoidingView').length, 0)
    const email = tree.root.findAllByType('TextInput')[0]
    await React.act(async () => email.props.onChangeText('wardrobe@example.com'))
    if (outcome === 'failure') mocks.resetError = new Error('[requestPasswordReset] Reset is temporarily unavailable.')
    await React.act(async () => button(tree, 'Send reset link').props.onPress())
    assert.equal(mocks.resetCalls, 1, 'forgot screen invokes the existing reset handler')
    if (outcome === 'failure') {
      assert.ok(hasText(tree, 'Reset is temporarily unavailable.'), 'failure is shown inline')
    } else {
      assert.ok(hasText(tree, 'Check your email'), 'existing successful reset path shows the check-email state')
      assert.ok(hasText(tree, 'If an account exists for wardrobe@example.com, we have sent a reset link. It can take a minute to arrive.'))
      assert.ok(!hasText(tree, "We've sent a reset link to"))
      assert.ok(hasText(tree, 'wardrobe@example.com'))
      assert.ok(hasText(tree, 'Resend in 30s'), 'resend cooldown starts at thirty seconds')
      const successBack = tree.root.findAllByType('Pressable').filter(node => node.props.testID === 'forgot-password-back')
      assert.equal(successBack.length, 1, 'reset-success screen also renders exactly one back control')
      assert.equal(successBack[0].props.accessibilityLabel, 'Back')
      assert.equal(mergedStyle(successBack[0].props.style).top, 32, 'reset-success back control is also screen-relative')
      const successHeadingViews = tree.root.findAllByType('View').filter(node => words(node).includes('Check your email'))
      assert.ok(successHeadingViews.some(node => !containsTestId(node, 'forgot-password-back')))
    }
    await unmount(tree)
  }

  {
    const HomeGreeting = await homeGreetingScreen()
    for (const [name, expectedName] of [['', null], [' ', null], ['Aisha', 'Aisha']] as const) {
      const tree = await mount(() => React.createElement(HomeGreeting, { name }))
      assert.ok(hasText(tree, 'Welcome back'))
      if (expectedName) {
        assert.ok(hasText(tree, expectedName), 'a real profile name remains visible')
        assert.equal(tree.root.findAllByType('Text').length, 2)
      } else {
        assert.ok(!hasText(tree, 'You'), 'empty or whitespace names are not replaced with a fabricated name')
        assert.equal(tree.root.findAllByType('Text').length, 1, 'unnamed greeting does not render a second name line')
      }
      await unmount(tree)
    }
  }

  const { StackRouter, StackActions } = requireFromProject(
    'expo-router/build/react-navigation/routers/StackRouter',
  )
  const stackRouter = StackRouter({})
  const stackOptions = { routeParamList: {}, routeGetIdList: {} }
  const hydratedProfiles = [
    {
      name: 'Amodka User',
      bodyType: 'hourglass',
      eyeColor: 'brown',
      skinTone: 'medium',
      undertone: 'warm',
      styleGoalPrimary: 'classic',
      onboardingComplete: true,
      expectedRoute: '/(tabs)',
      expectedStackRoute: '(tabs)',
    },
    {
      name: 'Amodka User',
      bodyType: 'hourglass',
      eyeColor: 'brown',
      skinTone: 'medium',
      undertone: 'warm',
      styleGoalPrimary: null,
      onboardingComplete: true,
      expectedRoute: '/onboarding',
      expectedStackRoute: 'onboarding',
    },
    {
      name: 'Amodka User',
      bodyType: 'hourglass',
      eyeColor: 'brown',
      skinTone: 'medium',
      undertone: 'warm',
      styleGoalPrimary: 'classic',
      onboardingComplete: false,
      expectedRoute: '/onboarding',
      expectedStackRoute: 'onboarding',
    },
    {
      name: '   ',
      bodyType: 'hourglass',
      eyeColor: 'brown',
      skinTone: 'medium',
      undertone: 'warm',
      styleGoalPrimary: 'classic',
      onboardingComplete: true,
      expectedRoute: '/onboarding',
      expectedStackRoute: 'onboarding',
    },
    {
      name: '',
      bodyType: null,
      eyeColor: null,
      skinTone: null,
      undertone: null,
      styleGoalPrimary: null,
      onboardingComplete: false,
      expectedRoute: '/onboarding',
      expectedStackRoute: 'onboarding',
    },
  ]

  for (const profile of hydratedProfiles) {
    reset()
    mocks.platformOS = 'android'
    mocks.stack = ['/welcome', '/sign-in']
    const SignIn = await signInScreen()
    const signInTree = await mount(SignIn)
    const [email, password] = signInTree.root.findAllByType('TextInput')
    await React.act(async () => {
      email.props.onChangeText('user@example.com')
      password.props.onChangeText('ValidPass1')
    })
    const submit = signInTree.root.findAllByType('TouchableOpacity')
      .filter(node => words(node).trim() === 'Sign in')
      .pop()
    assert.ok(submit, 'email sign-in button is rendered')
    await React.act(async () => submit.props.onPress())
    await React.act(async () => {
      mocks.appState = {
        ...mocks.appState,
        isAuthenticated: true,
        appReady: true,
        profile,
      }
      signInTree.update(React.createElement(SignIn))
    })
    assert.deepEqual(
      mocks.stack,
      [profile.expectedRoute === '/(tabs)' ? '/(tabs)' : '/'],
      'sign-in history is cleared and valid returning profiles go directly to Home',
    )
    assert.equal(mocks.dismisses, 1)

    mocks.routes = ['/']
    mocks.stack = ['/']
    mocks.appState = {
      ...mocks.appState,
      appReady: false,
      profile: {},
    }
    const indexTree = await mount(Index)
    const loadingStatus = indexTree.root.findAllByType('View')
      .find(node => node.props.accessibilityLabel === 'Preparing your wardrobe')
    assert.ok(loadingStatus, 'pending startup exposes a loading announcement')
    assert.equal(loadingStatus.props.accessible, true)
    assert.equal(loadingStatus.props.accessibilityRole, 'progressbar')
    assert.equal(loadingStatus.props.accessibilityLiveRegion, 'polite')
    assert.equal(loadingStatus.props['aria-live'], 'polite')
    assert.deepEqual(
      mocks.routes,
      ['/'],
      'authenticated returning user stays on the index while profile hydration is pending',
    )
    assert.deepEqual(
      mocks.stack,
      ['/'],
      'pending profile hydration does not restore the sign-in route',
    )

    await React.act(async () => {
      mocks.appState = {
        ...mocks.appState,
        appReady: true,
        profile,
      }
      indexTree.update(React.createElement(Index))
    })
    assert.ok(
      !indexTree.root.findAllByType('View')
        .some(node => node.props.accessibilityLabel === 'Preparing your wardrobe'),
      'loading announcement is removed when startup finishes',
    )
    assert.deepEqual(
      mocks.routes,
      ['/', profile.expectedRoute],
      `hydrated profile navigates to ${profile.expectedRoute}`,
    )
    assert.deepEqual(
      mocks.stack,
      [profile.expectedRoute],
      `Android Back cannot restore sign-in from ${profile.expectedRoute}`,
    )

    let backState = stackRouter.getInitialState({
      routeNames: ['welcome', 'sign-in', 'index', '(tabs)', 'onboarding'],
      routeParamList: {},
    })
    backState = stackRouter.getStateForAction(
      backState,
      StackActions.push('sign-in'),
      stackOptions,
    )
    backState = stackRouter.getStateForAction(
      backState,
      StackActions.popToTop(),
      stackOptions,
    )
    backState = stackRouter.getStateForAction(
      backState,
      StackActions.replace('index'),
      stackOptions,
    )
    backState = stackRouter.getStateForAction(
      backState,
      StackActions.replace(profile.expectedStackRoute),
      stackOptions,
    )
    assert.deepEqual(
      backState.routes.map((route: { name: string }) => route.name),
      [profile.expectedStackRoute],
      'profile-based destination is the only route left in the Android stack',
    )
    assert.equal(
      stackRouter.getStateForAction(backState, { type: 'GO_BACK' }, stackOptions),
      null,
      'Android Back has no sign-in route to reveal',
    )
    await unmount(indexTree)
    await unmount(signInTree)
  }

  const requiredFieldGaps = [
    { field: 'name', missingValue: '   ' },
    { field: 'bodyType', missingValue: null },
    { field: 'eyeColor', missingValue: null },
    { field: 'skinTone', missingValue: null },
    { field: 'undertone', missingValue: null },
    { field: 'styleGoalPrimary', missingValue: null },
  ] as const

  for (const method of ['google', 'apple'] as const) {
    const provider = method === 'google' ? 'Google' : 'Apple'
    for (const { field, missingValue } of requiredFieldGaps) {
      reset()
      mocks.platformOS = 'android'
      mocks.stack = ['/welcome', '/sign-in']
      const SignIn = await signInScreen()
      const signInTree = await mount(SignIn)
      await React.act(async () => button(signInTree, provider).props.onPress())
      await React.act(async () => {
        mocks.appState = {
          ...mocks.appState,
          isAuthenticated: true,
          appReady: true,
          profile: {
            name: 'Amodka User',
            bodyType: 'hourglass',
            eyeColor: 'brown',
            skinTone: 'medium',
            undertone: 'warm',
            styleGoalPrimary: 'classic',
            onboardingComplete: true,
            [field]: missingValue,
          },
        }
        signInTree.update(React.createElement(SignIn))
      })
      assert.deepEqual(mocks.stack, ['/'], `${provider} sign-in clears Android sign-in history`)

      const indexTree = await mount(Index)
      assert.deepEqual(
        mocks.routes,
        ['/', '/onboarding'],
        `${provider} sign-in with missing ${field} reaches onboarding`,
      )
      assert.deepEqual(
        mocks.stack,
        ['/onboarding'],
        `Android Back cannot restore sign-in after ${provider} routes to onboarding for missing ${field}`,
      )

      let backState = stackRouter.getInitialState({
        routeNames: ['welcome', 'sign-in', 'index', '(tabs)', 'onboarding'],
        routeParamList: {},
      })
      backState = stackRouter.getStateForAction(backState, StackActions.push('sign-in'), stackOptions)
      backState = stackRouter.getStateForAction(backState, StackActions.popToTop(), stackOptions)
      backState = stackRouter.getStateForAction(backState, StackActions.replace('index'), stackOptions)
      backState = stackRouter.getStateForAction(backState, StackActions.replace('onboarding'), stackOptions)
      assert.deepEqual(
        backState.routes.map((route: { name: string }) => route.name),
        ['onboarding'],
        `${provider} onboarding is the only route left for missing ${field}`,
      )
      assert.equal(
        stackRouter.getStateForAction(backState, { type: 'GO_BACK' }, stackOptions),
        null,
        `Android Back has no sign-in route to reveal after ${provider} sign-in with missing ${field}`,
      )
      await unmount(indexTree)
      await unmount(signInTree)
    }
  }

  for (const method of ['google', 'apple'] as const) {
    reset()
    mocks.platformOS = 'android'
    mocks.stack = ['/welcome', '/sign-in']
    const SignIn = await signInScreen()
    const signInTree = await mount(SignIn)
    const provider = method === 'google' ? 'Google' : 'Apple'
    await React.act(async () => button(signInTree, provider).props.onPress())
    await React.act(async () => {
      mocks.appState = {
        ...mocks.appState,
        isAuthenticated: true,
        appReady: true,
        profile: {
          name: 'Amodka User',
          bodyType: 'hourglass',
          eyeColor: 'brown',
          skinTone: 'medium',
          undertone: 'warm',
          styleGoalPrimary: 'classic',
          onboardingComplete: true,
        },
      }
      signInTree.update(React.createElement(SignIn))
    })
    assert.deepEqual(mocks.stack, ['/(tabs)'], `${provider} sign-in clears Android sign-in history`)

    mocks.routes = []
    mocks.stack = ['/']
    const indexTree = await mount(Index)
    assert.deepEqual(
      mocks.routes,
      ['/(tabs)'],
      `${provider} sign-in with a complete hydrated profile reaches the wardrobe`,
    )
    assert.deepEqual(
      mocks.stack,
      ['/(tabs)'],
      `Android Back cannot restore sign-in after ${provider} routes to the wardrobe`,
    )

    let backState = stackRouter.getInitialState({
      routeNames: ['welcome', 'sign-in', 'index', '(tabs)', 'onboarding'],
      routeParamList: {},
    })
    backState = stackRouter.getStateForAction(backState, StackActions.push('sign-in'), stackOptions)
    backState = stackRouter.getStateForAction(backState, StackActions.popToTop(), stackOptions)
    backState = stackRouter.getStateForAction(backState, StackActions.replace('index'), stackOptions)
    backState = stackRouter.getStateForAction(backState, StackActions.replace('(tabs)'), stackOptions)
    assert.deepEqual(
      backState.routes.map((route: { name: string }) => route.name),
      ['(tabs)'],
      `${provider} wardrobe is the only route left in the Android stack`,
    )
    assert.equal(
      stackRouter.getStateForAction(backState, { type: 'GO_BACK' }, stackOptions),
      null,
      `Android Back has no sign-in route to reveal after ${provider} sign-in`,
    )
    await unmount(indexTree)
    await unmount(signInTree)
  }

  console.log('AUTH-2 mounted confirmation, recovery, and sign-in navigation UI: all states passed')
}

void main().catch(error => { console.error(error); process.exitCode = 1 })