import { afterEach, expect, it, vi } from 'vitest'
import { createApp, defineComponent, effectScope, h, nextTick } from 'vue'
import FavoritesPop from '~/components/TopBar/components/FavoritesPop.vue'
import NotificationsPop from '~/components/TopBar/components/NotificationsPop.vue'
import { setupNecessarySettingsWatchers } from '~/contentScripts/views/necessarySettingsWatchers'
import { accessKey, settings } from '~/logic'
import api from '~/utils/api'

vi.mock('webextension-polyfill', () => ({ default: {} }))
vi.mock('~/utils/dataFormatter', () => ({ calcCurrentTime: vi.fn() }))
vi.mock('~/logic', async () => {
  const { ref } = await import('vue')
  return { settings: ref({ language: 'en', showTopBar: true }), accessKey: ref('') }
})
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: '' } }) }))
vi.mock('~/utils/api', () => ({
  default: {
    notification: { getUnreadMsg: vi.fn(), getUnreadDm: vi.fn() },
    favorite: { getFavoriteCategories: vi.fn(), getFavoriteResources: vi.fn() },
  },
}))
vi.mock('~/components/Empty.vue', () => ({ default: { render: () => null } }))
vi.mock('~/components/Loading.vue', () => ({ default: { render: () => null } }))

const cleanup: (() => void)[] = []
afterEach(() => {
  cleanup.splice(0).forEach(fn => fn())
  vi.resetAllMocks()
})

async function mount(component: typeof NotificationsPop | typeof FavoritesPop, props = {}) {
  const root = document.createElement('div')
  const app = createApp(component, props)
  app.config.globalProperties.$t = (key: string) => key
  app.component('ALink', defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }))
  app.mount(root)
  cleanup.push(() => app.unmount())
  await new Promise(resolve => setTimeout(resolve, 0))
  return root
}

it('renders unread counts after both notification requests resolve', async () => {
  vi.mocked(api.notification.getUnreadMsg).mockResolvedValue({ code: 0, data: { recv_reply: 101, at: 12, recv_like: 13, sys_msg: 14 } })
  vi.mocked(api.notification.getUnreadDm).mockResolvedValue({ code: 0, data: { follow_unread: 15 } })
  const root = await mount(NotificationsPop)
  expect(Array.from(root.querySelectorAll('a')).map(a => a.lastElementChild?.textContent?.trim())).toEqual(['99+', '12', '13', '14', '15'])
})

it('loads favorites with the supplied account ID when cookies are empty', async () => {
  vi.mocked(api.favorite.getFavoriteCategories).mockResolvedValue({ code: 0, data: { list: [{ id: 21, title: 'A' }, { id: 22, title: 'B' }] } })
  vi.mocked(api.favorite.getFavoriteResources).mockResolvedValue({ code: 0, data: { medias: [] } })
  const root = await mount(FavoritesPop, { mid: '123' })
  expect(api.favorite.getFavoriteCategories).toHaveBeenCalledWith({ up_mid: '123' })
  expect(api.favorite.getFavoriteResources).toHaveBeenCalledWith(expect.objectContaining({ media_id: 21 }))
  expect(root.querySelector('header a:last-child')?.getAttribute('href')).toContain('/123/favlist?fid=21')
  root.querySelectorAll('li')[1].click()
  await nextTick()
  expect(api.favorite.getFavoriteResources).toHaveBeenLastCalledWith(expect.objectContaining({ media_id: 22, pn: 1 }))
})

it('skips resource requests for an empty folder list', async () => {
  vi.mocked(api.favorite.getFavoriteCategories).mockResolvedValue({ code: 0, data: { list: [] } })
  await mount(FavoritesPop, { mid: '123' })
  expect(api.favorite.getFavoriteResources).not.toHaveBeenCalled()
})

it('applies appearance, account and top bar changes after initialization', async () => {
  const scope = effectScope()
  cleanup.push(() => scope.stop())
  scope.run(setupNecessarySettingsWatchers)
  settings.value.reduceFrostedGlassBlur = true
  await nextTick()
  const html = document.documentElement
  expect(html.classList.contains('reduce-frosted-glass-blur')).toBe(true)
  Object.assign(settings.value, { themeColor: '#123456', disableFrostedGlass: true, adaptToOtherPageStyles: true, showTopBar: false })
  accessKey.value = 'test'
  await nextTick()
  expect(html.classList.contains('reduce-frosted-glass-blur')).toBe(false)
  expect(html.style.getPropertyValue('--bew-theme-color')).toBe('#123456')
  for (const name of ['disable-frosted-glass', 'bewly-design'])
    expect(html.classList.contains(name)).toBe(true)
  expect(accessKey.value).toBe('')
  expect(settings.value.useOriginalBilibiliTopBar).toBe(true)
  settings.value.useOriginalBilibiliTopBar = false
  await nextTick()
  expect(settings.value.showTopBar).toBe(true)
  expect(html.classList.contains('remove-top-bar')).toBe(true)
})
