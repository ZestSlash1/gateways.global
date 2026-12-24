import { getSupabaseAdminClient } from '@/lib/server/auth'
import { supabase as defaultSupabase } from '@/lib/supabase'

export interface MobileDeviceRecord {
  userId: string
  pushToken: string
  platform: 'ios' | 'android'
  deviceName?: string
  updatedAt: string
  createdAt?: string
}

// In-memory fallback server state when Supabase mobile_devices table is not present
const inMemoryDevices = new Map<string, MobileDeviceRecord>()

/**
 * Registers or updates an Expo push token for a user.
 * Attempts Supabase upsert first; gracefully falls back to in-memory state.
 */
export async function registerDevice(params: {
  userId: string
  pushToken: string
  platform: 'ios' | 'android'
  deviceName?: string
}): Promise<MobileDeviceRecord> {
  const token = params.pushToken.trim()
  const record: MobileDeviceRecord = {
    userId: params.userId,
    pushToken: token,
    platform: params.platform,
    deviceName: params.deviceName?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  }

  // Update in-memory state
  inMemoryDevices.set(token, record)

  // Attempt Supabase upsert
  const client = getSupabaseAdminClient() || defaultSupabase
  if (client) {
    try {
      const { error } = await client.from('mobile_devices').upsert(
        {
          user_id: record.userId,
          push_token: record.pushToken,
          platform: record.platform,
          device_name: record.deviceName || null,
          updated_at: record.updatedAt,
        },
        { onConflict: 'push_token' }
      )
      if (error) {
        console.warn(
          '[mobile/device-store] Supabase mobile_devices table upsert error, falling back to server state:',
          error.message
        )
      }
    } catch (err) {
      console.warn(
        '[mobile/device-store] Supabase connection error while registering device:',
        err instanceof Error ? err.message : String(err)
      )
    }
  }

  return record
}

/**
 * Unregisters a specific push token or all tokens for a user.
 */
export async function unregisterDevice(params: {
  userId: string
  pushToken?: string
}): Promise<{ unregistered: string }> {
  const token = params.pushToken?.trim()

  if (token) {
    inMemoryDevices.delete(token)

    const client = getSupabaseAdminClient() || defaultSupabase
    if (client) {
      try {
        await client
          .from('mobile_devices')
          .delete()
          .eq('user_id', params.userId)
          .eq('push_token', token)
      } catch (err) {
        console.warn('[mobile/device-store] Supabase delete error:', err)
      }
    }
    return { unregistered: token }
  } else {
    // Remove all for user
    for (const [k, v] of inMemoryDevices.entries()) {
      if (v.userId === params.userId) {
        inMemoryDevices.delete(k)
      }
    }

    const client = getSupabaseAdminClient() || defaultSupabase
    if (client) {
      try {
        await client.from('mobile_devices').delete().eq('user_id', params.userId)
      } catch (err) {
        console.warn('[mobile/device-store] Supabase delete error:', err)
      }
    }
    return { unregistered: 'all' }
  }
}

/**
 * Retrieves all registered devices (optionally filtered by userId).
 */
export function getRegisteredDevices(userId?: string): MobileDeviceRecord[] {
  const all = Array.from(inMemoryDevices.values())
  if (userId) {
    return all.filter((d) => d.userId === userId)
  }
  return all
}

/**
 * Clears in-memory device store (primarily for unit tests).
 */
export function clearDeviceStoreForTests(): void {
  inMemoryDevices.clear()
}
