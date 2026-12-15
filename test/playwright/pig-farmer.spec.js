import { expect, test } from '@playwright/test'
import { getCaseworkingUrl } from '../support/serviceUrls.js'
import { submitPigFarmerApplication } from './support/pig-farmer-journey.js'

test('submit a Flying Pigs application', async ({ page }) => {
  const submittedReference = await submitPigFarmerApplication(page)
  await page.goto(getCaseworkingUrl())
  const applicationLink = page.getByRole('link', {
    name: submittedReference,
    exact: true
  })
  await expect(applicationLink).toBeVisible()
  await applicationLink.click()
})
