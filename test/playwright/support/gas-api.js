import fs from 'node:fs/promises'
import { expect } from '@playwright/test'

function getGasApiUrl() {
  if (process.env.GAS_API_URL) {
    return process.env.GAS_API_URL.replace(/\/$/, '') + '/'
  }

  const environment = process.env.ENVIRONMENT || 'dev'
  return `https://ephemeral-protected.api.${environment}.cdp-int.defra.cloud/fg-gas-backend/grants/`
  // return `https://fg-gas-backend.${environment}.cdp-int.defra.cloud/grants/`
}

function replacePlaceholders(value, replacements) {
  if (Array.isArray(value)) {
    return value.map((item) => replacePlaceholders(item, replacements))
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replacePlaceholders(item, replacements)
      ])
    )
  }

  if (typeof value === 'string') {
    return value.replace(
      /{{(random_client_ref|previous_client_ref|random_sbi|random_frn|current_datetime)}}/g,
      (match, key) => replacements[key] ?? match
    )
  }

  return value
}

function makeReference(prefix, length) {
  return `${prefix}${Math.random()
    .toString(36)
    .slice(2, 2 + length)}`
}

function apiHeaders() {
  if (!process.env.GAS_KEY) {
    throw new Error('GAS_KEY is required for grant API tests')
  }

  return {
    Authorization: `Bearer ${process.env.GAS_KEY}`,
    'Content-Type': 'application/json',
    'x-api-key': 'v7qmXu5R8yHXRuT4w2mM1wlFUvN3pXdz'
  }
}

async function postApplication(request, grantCode, payload) {
  const url = `${getGasApiUrl()}${grantCode}/applications`
  const headers = apiHeaders()

  console.info(`[GAS API] POST ${url}`)
  console.info(
    '[GAS API] Headers: Authorization=[REDACTED], x-api-key=[REDACTED], Content-Type=application/json'
  )
  console.info(`[GAS API] Request body:\n${JSON.stringify(payload, null, 2)}`)

  const response = await request.post(url, {
    headers,
    data: payload
  })

  console.info(`[GAS API] Response status: ${response.status()}`)
  return response
}

export async function submitGrantApplication(request, grantCode) {
  const payloadPath = new URL(
    `../../payloads/${grantCode}.json`,
    import.meta.url
  )
  const template = JSON.parse(await fs.readFile(payloadPath, 'utf8'))
  const clientRef = makeReference('client', 8)
  const sbi = String(Math.floor(100_000_000 + Math.random() * 900_000_000))
  const frn = String(Math.floor(1_000_000_000 + Math.random() * 9_000_000_000))
  const payload = replacePlaceholders(template, {
    random_client_ref: clientRef,
    random_sbi: sbi,
    random_frn: frn,
    current_datetime: new Date().toISOString()
  })

  const response = await postApplication(request, grantCode, payload)

  if (response.status() !== 204) {
    throw new Error(
      `Grant submission failed with HTTP ${response.status()}: ${await response.text()}`
    )
  }

  return { clientRef, sbi }
}

export async function submitGrantAmendment(
  request,
  grantCode,
  previousClientRef
) {
  const payloadPath = new URL(
    '../../payloads/frps-amend-application.json',
    import.meta.url
  )
  const template = JSON.parse(await fs.readFile(payloadPath, 'utf8'))
  const clientRef = makeReference('client', 8)
  const sbi = String(Math.floor(100_000_000 + Math.random() * 900_000_000))
  const frn = String(Math.floor(1_000_000_000 + Math.random() * 9_000_000_000))
  const payload = replacePlaceholders(template, {
    random_client_ref: clientRef,
    previous_client_ref: previousClientRef,
    random_sbi: sbi,
    random_frn: frn,
    current_datetime: new Date().toISOString()
  })

  const response = await postApplication(request, grantCode, payload)

  return {
    status: response.status(),
    body: await response.json().catch(() => null),
    clientRef
  }
}

export async function getGrantStatus(request, grantCode, clientRef) {
  const response = await request.get(
    `${getGasApiUrl()}${grantCode}/applications/${clientRef}/status`,
    { headers: apiHeaders() }
  )

  if (!response.ok()) {
    return { httpStatus: response.status() }
  }

  const body = await response.json()
  return Array.isArray(body) ? body[0] : body
}

export async function expectGrantStatus(
  request,
  grantCode,
  clientRef,
  expected,
  timeout = 60000
) {
  await expect
    .poll(
      () => getGrantStatus(request, grantCode, clientRef),
      {
        timeout,
        intervals: [3000],
        message: `Grant ${grantCode} status did not match for ${clientRef}`
      }
    )
    .toMatchObject({ ...expected, clientRef })
}
