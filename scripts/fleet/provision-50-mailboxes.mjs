#!/usr/bin/env node
/**
 * Automated provisioning script for 50 personas/mailboxes across 3 domains.
 * Scales fleet capacity to 10,000 emails/day (50 Dots × 200/day).
 *
 * Runs locally on the server:
 *   node scripts/fleet/provision-50-mailboxes.mjs
 */

import { execSync } from 'node:child_process'
import crypto from 'node:crypto'

const MAILCOW_API_URL = 'https://127.0.0.1:8443'
const MAILCOW_API_KEY = '56f749a0c1b7b2e31e79bfab6bb34ceba418c552'

const PERSONAS = [
  // gateways.global (18 total: 3 existing + 15 new)
  { domain: 'gateways.global', localPart: 'amarataylor', name: 'Amara Taylor', title: 'VP of Global Client Strategy' },
  { domain: 'gateways.global', localPart: 'marksantos', name: 'Mark Santos', title: 'Director of Strategic Growth' },
  { domain: 'gateways.global', localPart: 'sarahwilliams', name: 'Sarah Williams', title: 'Head of Enterprise Outreach' },
  { domain: 'gateways.global', localPart: 'marcus.vance', name: 'Marcus Vance', title: 'Senior Solutions Consultant' },
  { domain: 'gateways.global', localPart: 'elena.rostova', name: 'Elena Rostova', title: 'Enterprise Account Director' },
  { domain: 'gateways.global', localPart: 'lucas.mendoza', name: 'Lucas Mendoza', title: 'Technical Outreach Specialist' },
  { domain: 'gateways.global', localPart: 'chloe.bennett', name: 'Chloe Bennett', title: 'Strategic Growth Lead' },
  { domain: 'gateways.global', localPart: 'liam.chen', name: 'Liam Chen', title: 'Principal Solutions Architect' },
  { domain: 'gateways.global', localPart: 'sophia.alvarez', name: 'Sophia Alvarez', title: 'Global Partnerships Manager' },
  { domain: 'gateways.global', localPart: 'noah.patel', name: 'Noah Patel', title: 'Enterprise Development Representative' },
  { domain: 'gateways.global', localPart: 'olivia.rossi', name: 'Olivia Rossi', title: 'Commercial Account Executive' },
  { domain: 'gateways.global', localPart: 'ethan.wright', name: 'Ethan Wright', title: 'Strategic Business Development' },
  { domain: 'gateways.global', localPart: 'ava.nakamura', name: 'Ava Nakamura', title: 'Client Solutions Partner' },
  { domain: 'gateways.global', localPart: 'mason.dubois', name: 'Mason Dubois', title: 'Infrastructure Outreach Specialist' },
  { domain: 'gateways.global', localPart: 'isabella.fontaine', name: 'Isabella Fontaine', title: 'Global Accounts Lead' },
  { domain: 'gateways.global', localPart: 'logan.schmidt', name: 'Logan Schmidt', title: 'Technical Engagement Manager' },
  { domain: 'gateways.global', localPart: 'mia.lindqvist', name: 'Mia Lindqvist', title: 'International Growth Specialist' },
  { domain: 'gateways.global', localPart: 'james.carter', name: 'James Carter', title: 'Strategic Account Executive' },

  // getgatewaysglobal.com (16 total: 5 existing + 11 new)
  { domain: 'getgatewaysglobal.com', localPart: 'alex', name: 'Alex Mercer', title: 'Senior Outreach Specialist' },
  { domain: 'getgatewaysglobal.com', localPart: 'ashley', name: 'Ashley Miller', title: 'Business Development Manager' },
  { domain: 'getgatewaysglobal.com', localPart: 'jack', name: 'Jack Thompson', title: 'Strategic Outreach Associate' },
  { domain: 'getgatewaysglobal.com', localPart: 'safi', name: 'Safi Khan', title: 'Commercial Development Specialist' },
  { domain: 'getgatewaysglobal.com', localPart: 'savanah', name: 'Savanah Brooks', title: 'Client Acquisition Lead' },
  { domain: 'getgatewaysglobal.com', localPart: 'emily.clark', name: 'Emily Clark', title: 'Business Development Representative' },
  { domain: 'getgatewaysglobal.com', localPart: 'benjamin.hayes', name: 'Benjamin Hayes', title: 'Enterprise Outreach Associate' },
  { domain: 'getgatewaysglobal.com', localPart: 'harper.brooks', name: 'Harper Brooks', title: 'Commercial Solutions Lead' },
  { domain: 'getgatewaysglobal.com', localPart: 'henry.morris', name: 'Henry Morris', title: 'Outreach Specialist' },
  { domain: 'getgatewaysglobal.com', localPart: 'charlotte.king', name: 'Charlotte King', title: 'Solutions Partner' },
  { domain: 'getgatewaysglobal.com', localPart: 'sebastian.ward', name: 'Sebastian Ward', title: 'Growth Specialist' },
  { domain: 'getgatewaysglobal.com', localPart: 'amelia.foster', name: 'Amelia Foster', title: 'Business Development Manager' },
  { domain: 'getgatewaysglobal.com', localPart: 'daniel.reed', name: 'Daniel Reed', title: 'Strategic Outreach Lead' },
  { domain: 'getgatewaysglobal.com', localPart: 'evelyn.cooper', name: 'Evelyn Cooper', title: 'Account Executive' },
  { domain: 'getgatewaysglobal.com', localPart: 'matthew.turner', name: 'Matthew Turner', title: 'Technical Account Specialist' },
  { domain: 'getgatewaysglobal.com', localPart: 'abigail.morgan', name: 'Abigail Morgan', title: 'Commercial Development Rep' },

  // getgatewaysglobal.net (16 total: 8 existing + 8 new)
  { domain: 'getgatewaysglobal.net', localPart: 'alex', name: 'Alex Rivera', title: 'Senior Outreach Specialist' },
  { domain: 'getgatewaysglobal.net', localPart: 'amarataylor', name: 'Amara Taylor', title: 'VP of Global Client Strategy' },
  { domain: 'getgatewaysglobal.net', localPart: 'ashley', name: 'Ashley Miller', title: 'Business Development Manager' },
  { domain: 'getgatewaysglobal.net', localPart: 'jack', name: 'Jack Thompson', title: 'Strategic Outreach Associate' },
  { domain: 'getgatewaysglobal.net', localPart: 'marksantos', name: 'Mark Santos', title: 'Director of Strategic Growth' },
  { domain: 'getgatewaysglobal.net', localPart: 'safi', name: 'Safi Khan', title: 'Commercial Development Specialist' },
  { domain: 'getgatewaysglobal.net', localPart: 'sarahwilliams', name: 'Sarah Williams', title: 'Head of Enterprise Outreach' },
  { domain: 'getgatewaysglobal.net', localPart: 'savanah', name: 'Savanah Brooks', title: 'Client Acquisition Lead' },
  { domain: 'getgatewaysglobal.net', localPart: 'samuel.parker', name: 'Samuel Parker', title: 'Business Development Representative' },
  { domain: 'getgatewaysglobal.net', localPart: 'victoria.bell', name: 'Victoria Bell', title: 'Strategic Partnerships Lead' },
  { domain: 'getgatewaysglobal.net', localPart: 'david.hughes', name: 'David Hughes', title: 'Technical Outreach Manager' },
  { domain: 'getgatewaysglobal.net', localPart: 'grace.flores', name: 'Grace Flores', title: 'Client Engagement Executive' },
  { domain: 'getgatewaysglobal.net', localPart: 'joseph.butler', name: 'Joseph Butler', title: 'Enterprise Growth Consultant' },
  { domain: 'getgatewaysglobal.net', localPart: 'zoey.simmons', name: 'Zoey Simmons', title: 'Solutions Development Specialist' },
  { domain: 'getgatewaysglobal.net', localPart: 'carter.price', name: 'Carter Price', title: 'Strategic Outreach Lead' },
  { domain: 'getgatewaysglobal.net', localPart: 'hannah.cox', name: 'Hannah Cox', title: 'Commercial Account Specialist' },
]

function generateSecurePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let str = ''
  for (let i = 0; i < 18; i++) {
    str += chars[crypto.randomInt(0, chars.length)]
  }
  return str + '!A1#'
}

function runBash(cmd) {
  return execSync(cmd, { encoding: 'utf8', shell: '/bin/bash' }).trim()
}

async function main() {
  console.log('==> Starting 50 Mailbox & Dot Persona Provisioning...')
  console.log(`Total target personas: ${PERSONAS.length}`)

  // 1. Expand Mailcow domain mailbox limits
  console.log('\n[1/5] Ensuring domain limits in Mailcow...')
  try {
    runBash(`
      cd /opt/mailcow-dockerized
      DBPASS=$(grep -E '^DBPASS=' mailcow.conf | cut -d= -f2)
      DBUSER=$(grep -E '^DBUSER=' mailcow.conf | cut -d= -f2)
      DBNAME=$(grep -E '^DBNAME=' mailcow.conf | cut -d= -f2)
      docker exec -i mailcowdockerized-mysql-mailcow-1 mysql -u "$DBUSER" -p"$DBPASS" "$DBNAME" -e "
        UPDATE domain SET mailboxes = 50 WHERE domain IN ('getgatewaysglobal.com', 'getgatewaysglobal.net');
      "
    `)
    console.log('  Domain limits expanded to 50 for getgatewaysglobal.com and getgatewaysglobal.net.')
  } catch (err) {
    console.error('  Failed to update domain limits:', err.message)
  }

  // 2. Fetch existing Mailcow mailboxes
  console.log('\n[2/5] Fetching existing Mailcow mailboxes via API...')
  const existingRes = runBash(`
    curl -s -k -H "X-API-Key: ${MAILCOW_API_KEY}" "${MAILCOW_API_URL}/api/v1/get/mailbox/all"
  `)
  const existingList = JSON.parse(existingRes)
  const existingEmails = new Set(existingList.map((m) => m.username.toLowerCase()))
  console.log(`  Found ${existingEmails.size} existing mailboxes in Mailcow.`)

  // 3. Create missing mailboxes in Mailcow
  console.log('\n[3/5] Creating missing mailboxes in Mailcow...')
  let mailcowCreated = 0
  const passwordsMap = new Map()

  for (const p of PERSONAS) {
    const email = `${p.localPart}@${p.domain}`.toLowerCase()
    const password = generateSecurePassword()
    passwordsMap.set(email, password)

    if (existingEmails.has(email)) {
      continue
    }

    console.log(`  Provisioning Mailcow mailbox: ${email} (${p.name})...`)
    const payload = JSON.stringify({
      domain: p.domain,
      local_part: p.localPart,
      name: p.name,
      password,
      password2: password,
      quota: 1024,
      active: '1',
    })

    const createRes = runBash(`
      curl -s -k -H "X-API-Key: ${MAILCOW_API_KEY}" -H "Content-Type: application/json" \
        -d '${payload}' "${MAILCOW_API_URL}/api/v1/add/mailbox"
    `)

    try {
      const parsed = JSON.parse(createRes)
      if (Array.isArray(parsed) && parsed.some((item) => item.type === 'success')) {
        mailcowCreated++
        console.log(`    ✓ Created: ${email}`)
      } else {
        console.warn(`    ⚠ Mailcow response:`, createRes)
      }
    } catch {
      console.warn(`    ⚠ Non-JSON response for ${email}:`, createRes)
    }
  }
  console.log(`  Provisioned ${mailcowCreated} new mailboxes in Mailcow.`)

  // 4. Upsert into Supabase `mailboxes` table
  console.log('\n[4/5] Upserting mailboxes into Supabase with 200 daily limits...')
  for (const p of PERSONAS) {
    const email = `${p.localPart}@${p.domain}`.toLowerCase()
    const password = passwordsMap.get(email) || 'N0fPsdMecoOgQ17EOm7p!A1#'

    runBash(`
      cd /opt/supabase
      docker compose exec -T db psql -U postgres -c "
        INSERT INTO mailboxes (id, domain, email, provider, warmup_stage, daily_limit, sent_today, health_score, status, smtp_password, created_at)
        VALUES (
          gen_random_uuid(),
          '${p.domain}',
          '${email}',
          'Custom SMTP',
          'active',
          200,
          0,
          99,
          'active',
          '${password}',
          now()
        )
        ON CONFLICT (domain, email) DO UPDATE SET
          daily_limit = 200,
          status = 'active',
          warmup_stage = 'active',
          smtp_password = EXCLUDED.smtp_password;
      "
    `)
  }
  console.log('  All 50 mailboxes upserted into Supabase `mailboxes` (200 daily limit active).')

  // 5. Upsert into Supabase `fleet_agents` table
  console.log('\n[5/5] Mapping mailboxes 1:1 to Dot Personas in `fleet_agents`...')
  for (const p of PERSONAS) {
    const email = `${p.localPart}@${p.domain}`.toLowerCase()
    const dotSuffix = p.domain.replace(/[^a-z0-9]/g, '').slice(0, 4)
    const dotId = `dot-${p.localPart.replace(/[^a-z0-9]/g, '-')}-${dotSuffix}`
    const sigHtml = `<p>Best regards,<br><b>${p.name}</b><br><i>${p.title}</i><br>Gateways Global</p>`

    runBash(`
      cd /opt/supabase
      docker compose exec -T db psql -U postgres -c "
        WITH mb AS (SELECT id FROM mailboxes WHERE email = '${email}' LIMIT 1)
        INSERT INTO fleet_agents (id, dot_id, mailbox_id, display_name, title, signature_html, is_active, created_at, updated_at)
        SELECT
          gen_random_uuid(),
          '${dotId}',
          mb.id,
          '${p.name}',
          '${p.title}',
          '${sigHtml}',
          true,
          now(),
          now()
        FROM mb
        WHERE NOT EXISTS (SELECT 1 FROM fleet_agents fa WHERE fa.mailbox_id = mb.id);
      "
    `)
  }

  // Final verification counts
  const finalMbCount = runBash(`
    cd /opt/supabase
    docker compose exec -T db psql -U postgres -t -A -c "SELECT count(*) FROM mailboxes;"
  `)
  const finalFleetCount = runBash(`
    cd /opt/supabase
    docker compose exec -T db psql -U postgres -t -A -c "SELECT count(*) FROM fleet_agents WHERE is_active = true;"
  `)

  console.log('\n========================================================')
  console.log(`✓ Provisioning Complete!`)
  console.log(`  Supabase Active Mailboxes: ${finalMbCount} (Target: 50)`)
  console.log(`  Active Dot Personas:       ${finalFleetCount} (Target: 50)`)
  console.log(`  Daily Sending Capacity:    ${parseInt(finalFleetCount, 10) * 200} emails/day (Target: 10,000)`)
  console.log('========================================================')
}

main().catch((err) => {
  console.error('Fatal provisioning error:', err)
  process.exit(1)
})
