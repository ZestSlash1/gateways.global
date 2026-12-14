import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { POST, DELETE } from './devices/route'
import { clearDeviceStoreForTests, getRegisteredDevices } from './device-store'

describe('Mobile Devices API (/api/mobile/devices)', () => {
  beforeEach(() => {
    clearDeviceStoreForTests()
  })

  it('rejects unauthenticated requests with 401 in production', async () => {
    const prevEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      const req = new NextRequest('http://localhost:3000/api/mobile/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pushToken: 'ExponentPushToken[abc1234]', platform: 'ios' }),
      })

      const res = await POST(req)
      assert.strictEqual(res.status, 401)
      const data = await res.json()
      assert.strictEqual(data.code, 'UNAUTHORIZED')
    } finally {
      ;(process.env as any).NODE_ENV = prevEnv
    }
  })

  it('validates request payload (requires pushToken and valid platform)', async () => {
    const reqNoToken = new NextRequest('http://localhost:3000/api/mobile/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-role': 'viewer',
      },
      body: JSON.stringify({ platform: 'ios' }),
    })
    const resNoToken = await POST(reqNoToken)
    assert.strictEqual(resNoToken.status, 400)
    const dataNoToken = await resNoToken.json()
    assert.strictEqual(dataNoToken.ok, false)

    const reqBadPlatform = new NextRequest('http://localhost:3000/api/mobile/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-role': 'viewer',
      },
      body: JSON.stringify({ pushToken: 'ExponentPushToken[123]', platform: 'windows' }),
    })
    const resBadPlatform = await POST(reqBadPlatform)
    assert.strictEqual(resBadPlatform.status, 400)
  })

  it('registers a device successfully for an authenticated viewer', async () => {
    const req = new NextRequest('http://localhost:3000/api/mobile/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-role': 'viewer',
        'x-test-user-id': 'user-mobile-1',
      },
      body: JSON.stringify({
        pushToken: 'ExponentPushToken[ios-token-1]',
        platform: 'ios',
        deviceName: "Alice's iPhone",
      }),
    })

    const res = await POST(req)
    assert.strictEqual(res.status, 200)
    const body = await res.json()
    assert.strictEqual(body.ok, true)
    assert.strictEqual(body.device.pushToken, 'ExponentPushToken[ios-token-1]')
    assert.strictEqual(body.device.platform, 'ios')
    assert.strictEqual(body.device.deviceName, "Alice's iPhone")

    const devices = getRegisteredDevices('user-mobile-1')
    assert.strictEqual(devices.length, 1)
    assert.strictEqual(devices[0].pushToken, 'ExponentPushToken[ios-token-1]')
  })

  it('unregisters device via DELETE query param or body', async () => {
    // First register
    const regReq = new NextRequest('http://localhost:3000/api/mobile/devices', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-test-role': 'operator',
        'x-test-user-id': 'user-mobile-2',
      },
      body: JSON.stringify({
        pushToken: 'ExponentPushToken[android-token-2]',
        platform: 'android',
      }),
    })
    await POST(regReq)
    assert.strictEqual(getRegisteredDevices('user-mobile-2').length, 1)

    // Unregister with DELETE
    const delReq = new NextRequest(
      'http://localhost:3000/api/mobile/devices?pushToken=ExponentPushToken[android-token-2]',
      {
        method: 'DELETE',
        headers: {
          'x-test-role': 'operator',
          'x-test-user-id': 'user-mobile-2',
        },
      }
    )
    const delRes = await DELETE(delReq)
    assert.strictEqual(delRes.status, 200)
    const delBody = await delRes.json()
    assert.strictEqual(delBody.ok, true)

    assert.strictEqual(getRegisteredDevices('user-mobile-2').length, 0)
  })
})
