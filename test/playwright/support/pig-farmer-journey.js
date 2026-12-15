import { expect } from '@playwright/test'
import { signInToGrants } from './caseworking-auth.js'

function grantsUiBaseUrl() {
  if (process.env.GRANTS_UI_URL) {
    return process.env.GRANTS_UI_URL.replace(/\/$/, '')
  }

  const environment = process.env.ENVIRONMENT || 'dev'
  return environment === 'localhost'
    ? 'http://localhost:3000'
    : `https://grants-ui.${environment}.cdp-int.defra.cloud`
}

export async function submitPigFarmerApplication(
  page,
  path = 'flying-pigs/start',
  authenticate = false
) {
  const applicationUrl = `${grantsUiBaseUrl()}/${path}`
  if (authenticate) {
    await signInToGrants(page, applicationUrl)
  } else {
    await page.goto(applicationUrl)
  }

  await page
    .locator('button[data-prevent-double-click="true"].govuk-button--start')
    .click()
  await page.locator('label[for="isPigFarmer"]').click()

  const continueButton = page.locator(
    'button[data-prevent-double-click="true"].govuk-button'
  )
  await continueButton.click()
  await page.locator('input[name="totalPigs"]').fill('100')
  await continueButton.click()

  for (const breed of [
    'Large White',
    'British Landrace',
    'Berkshire',
    'Other'
  ]) {
    await page.getByText(breed, { exact: true }).click()
  }
  await continueButton.click()

  for (const field of [
    'whitePigsCount',
    'britishLandracePigsCount',
    'berkshirePigsCount',
    'otherPigsCount'
  ]) {
    await page.locator(`input[name="${field}"]`).fill('25')
    await continueButton.click()
  }

  await continueButton.click()
  await continueButton.click()

  await expect(page.locator('.govuk-panel--confirmation')).toBeVisible()
  const referenceNumber = page.locator('.govuk-panel__body strong')
  await expect(referenceNumber).toHaveText(
    /^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/i
  )
  return (await referenceNumber.innerText()).trim().toLowerCase()
}
