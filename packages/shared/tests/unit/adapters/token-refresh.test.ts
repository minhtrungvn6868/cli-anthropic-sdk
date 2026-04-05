import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

const TOKEN_REFRESH_URL = 'https://platform.claude.com/v1/oauth/token'

// ---------------------------------------------------------------------------
// Mock node:child_process and node:fs at module level (ESM-safe)
// ---------------------------------------------------------------------------

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn(),
  execSync: vi.fn(),
}))

vi.mock('node:fs', () => ({
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  mkdirSync: vi.fn(),
  existsSync: vi.fn(),
}))

vi.mock('node:os', () => ({
  homedir: vi.fn(() => '/tmp/test-home'),
  userInfo: vi.fn(() => ({ username: 'testuser' })),
}))

import * as childProcess from 'node:child_process'
import * as fs from 'node:fs'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCreds(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: 'access-token-old',
    refreshToken: 'refresh-token-abc',
    expiresAt: Date.now() + 60 * 60 * 1000,
    scopes: ['user:inference'],
    subscriptionType: null,
    ...overrides,
  }
}

function mockKeychainReturn(creds: ReturnType<typeof makeCreds>) {
  vi.mocked(childProcess.execFileSync).mockReturnValue(
    JSON.stringify({ claudeAiOauth: creds }) as unknown as Buffer,
  )
}

function mockKeychainFail() {
  vi.mocked(childProcess.execFileSync).mockImplementation(() => {
    throw new Error('keychain not available')
  })
}

function mockFileCredentials(creds: ReturnType<typeof makeCreds>) {
  mockKeychainFail()
  vi.mocked(fs.readFileSync).mockReturnValue(
    JSON.stringify({ claudeAiOauth: creds }) as unknown as Buffer,
  )
}

// ---------------------------------------------------------------------------
// MSW server
// ---------------------------------------------------------------------------

const server = setupServer()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(childProcess.execSync).mockReturnValue('' as unknown as Buffer)
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => {
  server.resetHandlers()
  server.close()
  vi.useRealTimers()
})

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('TokenRefreshService', () => {
  it('does NOT call the refresh endpoint when token is not expired', async () => {
    mockKeychainReturn(makeCreds({ expiresAt: Date.now() + 60 * 60 * 1000 }))

    let refreshCalled = false
    server.use(
      http.post(TOKEN_REFRESH_URL, () => {
        refreshCalled = true
        return HttpResponse.json({ access_token: 'new', expires_in: 3600 })
      }),
    )

    const { TokenRefreshService } = await import('../../../src/adapters/api-claude-oauth.js')
    const svc = new TokenRefreshService()
    await svc.checkAndRefresh()

    expect(refreshCalled).toBe(false)
  })

  it('calls the refresh endpoint and spawns a new client when token is expired', async () => {
    mockKeychainReturn(
      makeCreds({ expiresAt: Date.now() - 1000 }), // expired 1s ago
    )

    server.use(
      http.post(TOKEN_REFRESH_URL, () =>
        HttpResponse.json({
          access_token: 'new-access-token',
          refresh_token: 'new-refresh-token',
          expires_in: 3600,
          scope: 'user:inference',
        }),
      ),
    )

    const { TokenRefreshService } = await import('../../../src/adapters/api-claude-oauth.js')
    const svc = new TokenRefreshService()

    const clientBefore = await svc.getClient()
    await svc.checkAndRefresh()
    const clientAfter = await svc.getClient()

    expect(clientAfter).not.toBe(clientBefore)
  })

  it('getClient returns the same client instance on repeated calls without refresh', async () => {
    mockKeychainReturn(makeCreds())

    const { TokenRefreshService } = await import('../../../src/adapters/api-claude-oauth.js')
    const svc = new TokenRefreshService()

    const c1 = await svc.getClient()
    const c2 = await svc.getClient()

    expect(c1).toBe(c2)
  })

  it('still returns the old client when refresh endpoint fails', async () => {
    // First: valid token so getClient() succeeds
    mockKeychainReturn(makeCreds({ expiresAt: Date.now() + 60 * 60 * 1000 }))

    const { TokenRefreshService } = await import('../../../src/adapters/api-claude-oauth.js')
    const svc = new TokenRefreshService()
    const clientBefore = await svc.getClient()

    // Now simulate: token expired + refresh fails
    mockKeychainReturn(makeCreds({ expiresAt: Date.now() - 1000 }))
    server.use(
      http.post(TOKEN_REFRESH_URL, () =>
        HttpResponse.json({ error: 'invalid_grant' }, { status: 400 }),
      ),
    )

    await svc.checkAndRefresh()
    const clientAfter = await svc.getClient()

    // refresh failed → same old client still returned
    expect(clientAfter).toBe(clientBefore)
  })

  it('stop() clears the interval so the cron does not fire additional times', async () => {
    vi.useFakeTimers()

    mockKeychainReturn(makeCreds({ expiresAt: Date.now() - 1000 }))

    let refreshCalled = 0
    server.use(
      http.post(TOKEN_REFRESH_URL, () => {
        refreshCalled++
        return HttpResponse.json({ access_token: 'tok', expires_in: 3600 })
      }),
    )

    const { TokenRefreshService } = await import('../../../src/adapters/api-claude-oauth.js')
    const svc = new TokenRefreshService()

    svc.start()
    svc.stop()

    // Flush the initial async fire from start()
    await vi.runAllTimersAsync()

    const countAfterStop = refreshCalled

    // Advance 10 more minutes — interval is cleared, should not increase
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)

    expect(refreshCalled).toBe(countAfterStop)
  })

  it('works with file-based credentials when keychain is unavailable', async () => {
    mockFileCredentials(
      makeCreds({ expiresAt: Date.now() - 1000 }),
    )

    server.use(
      http.post(TOKEN_REFRESH_URL, () =>
        HttpResponse.json({ access_token: 'file-based-new', expires_in: 3600 }),
      ),
    )

    const { TokenRefreshService } = await import('../../../src/adapters/api-claude-oauth.js')
    const svc = new TokenRefreshService()

    const clientBefore = await svc.getClient()
    await svc.checkAndRefresh()
    const clientAfter = await svc.getClient()

    expect(clientAfter).not.toBe(clientBefore)
  })
})
