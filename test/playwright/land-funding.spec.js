import { expect, test } from '@playwright/test'
import { getCaseworkingUrl } from '../support/serviceUrls.js'
import {
  signInToCaseworking,
  signInToGrants
} from './support/caseworking-auth.js'

function grantsUiBaseUrl() {
  if (process.env.GRANTS_UI_URL) {
    return process.env.GRANTS_UI_URL.replace(/\/$/, '')
  }

  const environment = process.env.ENVIRONMENT || 'dev'
  return environment === 'localhost'
    ? 'http://localhost:3000'
    : `https://grants-ui.${environment}.cdp-int.defra.cloud`
}

test('complete the Land Funding application journey', async ({ page }) => {
  const applicationUrl = `${grantsUiBaseUrl()}/find-funding-for-land-or-farms/start`
  await signInToGrants(page, applicationUrl)

  await page.getByRole('button', { name: 'Start now', exact: true }).click()
  const continueButton = page.getByRole('button', {
    name: 'Continue',
    exact: true
  })
  await continueButton.click()
  await page.locator('#hasCheckedLandIsUpToDate').check()
  await continueButton.click()
  await page.locator('#agreementName').fill("Joe's Farm Funding 2025")
  await continueButton.click()
  await page.locator('input[value="SD6743-8083"]').check()
  await continueButton.click()
  await page.locator('#selectedActions').check()
  await page.locator('#qty-CMOR1').fill('4.53411065')
  await continueButton.click()
  await page.locator('input[value="false"]').check()
  await continueButton.click()
  await continueButton.click()
  await page
    .getByRole('button', { name: 'I agree - submit my application' })
    .click()

  await expect(page.locator('.govuk-panel--confirmation')).toBeVisible()
  const referenceNumber = page.locator('.govuk-panel__body strong')
  await expect(referenceNumber).toHaveText(
    /^[a-z0-9]{3}-[a-z0-9]{3}-[a-z0-9]{3}$/i
  )
  const submittedReference = (await referenceNumber.innerText())
    .trim()
    .toLowerCase()

  await signInToCaseworking(page)
  await page.goto(getCaseworkingUrl())
  await page
    .getByRole('link', { name: submittedReference, exact: true })
    .click()
  await page.getByRole('link', { name: 'Application', exact: true }).click()

  const answersTable = page
    .getByRole('table')
    .filter({ has: page.getByRole('caption', { name: 'Answers' }) })
  await expect(answersTable).toContainText('hasCheckedLandIsUpToDate')
  await expect(answersTable).toContainText('true')
  await expect(answersTable).toContainText("Joe's Farm Funding 2025")
  await expect(answersTable).toContainText('CMOR1')
  await expect(answersTable).toContainText('4.53411065 ha')
})
