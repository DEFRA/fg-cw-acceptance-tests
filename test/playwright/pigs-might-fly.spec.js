import { expect, test } from '@playwright/test'
import { getAgreementUrl, getCaseworkingUrl } from '../support/serviceUrls.js'
import { signInToCaseworking } from './support/caseworking-auth.js'
import { submitPigFarmerApplication } from './support/pig-farmer-journey.js'

const reviewTasks = [
  'Verify pig farmer status',
  'Check pig stock numbers',
  'Check number of White Pigs'
]

async function openPmfCase(page, referenceNumber) {
  await signInToCaseworking(page, 'writer')
  await page.goto(getCaseworkingUrl())
  const caseLink = page.getByRole('link', {
    name: referenceNumber,
    exact: true
  })
  await expect(caseLink).toBeVisible({ timeout: 60000 })
  await caseLink.click()
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
}

async function completePmfReview(page) {
  await page.getByRole('link', { name: 'Tasks', exact: true }).click()
  await page.getByRole('button', { name: 'Start', exact: true }).click()

  for (const taskName of reviewTasks) {
    await page.getByRole('link', { name: taskName, exact: true }).click()
    const accept = page.getByRole('radio', { name: 'Accept', exact: true })
    await accept.check()
    const conditionalComment = page.locator(
      `#conditional-${await accept.getAttribute('id')} textarea`
    )
    if (await conditionalComment.count()) {
      await conditionalComment.fill(taskName)
    }
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  }

  for (const [value, taskName] of [
    ['1234566', 'Capture Siti/FC reference'],
    ['4999', 'Capture herd size'],
    ['28/09/2026', 'Capture inspection date']
  ]) {
    await page.getByRole('link', { name: taskName, exact: true }).click()
    await page.locator('#value').fill(value)
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  }

  await page.locator('input[value="APPROVE_APPLICATION"]').check()
  const approvalComment = page.locator('#APPROVE_APPLICATION-comment')
  if (await approvalComment.count()) {
    await approvalComment.fill('Pig farmer application reviewed')
  }
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(
    page.getByRole('link', { name: 'Agreements', exact: true })
  ).toBeVisible()
}

async function sendAgreement(page) {
  await page
    .getByRole('link', {
      name: 'Notify customer that draft agreement is ready',
      exact: true
    })
    .click()
  await page
    .getByRole('radio', { name: 'Sent to customer', exact: true })
    .check()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await page
    .locator('#AGREEMENT_SENT-comment')
    .fill('Agreement sent to customer')
  await page.locator('input[value="AGREEMENT_SENT"]').check()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Agreement with applicant' })
  ).toBeVisible()
}

async function acceptAgreement(page) {
  await page.goto(getAgreementUrl())
  await page.getByRole('link', { name: 'Continue', exact: true }).click()
  await page.locator('input[value="confirmed"]').check()
  await page.getByRole('button', { name: 'Accept offer', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Agreement offer accepted' })
  ).toBeVisible()
}

async function expectCaseStatus(page, referenceNumber, status) {
  await expect
    .poll(
      async () => {
        await page.reload()
        const row = page.locator('tbody tr').filter({
          has: page.getByRole('link', { name: referenceNumber, exact: true })
        })
        return (await row.innerText()).includes(status)
      },
      { timeout: 60000 }
    )
    .toBe(true)
}

test.describe('Flying Pigs caseworker journeys', () => {
  test('withdraws a Flying Pigs application after review', async ({ page }) => {
    const referenceNumber = await submitPigFarmerApplication(
      page,
      'pigs-might-fly/start',
      true
    )
    await openPmfCase(page, referenceNumber)
    await completePmfReview(page)
    await sendAgreement(page)

    await page.locator('input[value="WITHDRAW_APPLICATION"]').check()
    const withdrawComment = page.locator('#WITHDRAW_APPLICATION-comment')
    if (await withdrawComment.count()) {
      await withdrawComment.fill('Withdraw application')
    }
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expectCaseStatus(page, referenceNumber, 'Withdrawn')
  })

  test('accepts and terminates a Flying Pigs agreement', async ({ page }) => {
    const referenceNumber = await submitPigFarmerApplication(
      page,
      'pigs-might-fly/start',
      true
    )
    await openPmfCase(page, referenceNumber)
    await completePmfReview(page)
    await sendAgreement(page)
    await acceptAgreement(page)

    await page.goto(getCaseworkingUrl())
    await page.getByRole('link', { name: referenceNumber, exact: true }).click()
    await expect(page.getByTestId('stage-heading')).toContainText('Monitoring')
    await expectCaseStatus(page, referenceNumber, 'Agreement accepted')

    await page.getByRole('link', { name: 'Tasks', exact: true }).click()
    await page.locator('#comment').fill('INITIATE TERMINATION')
    await page.getByRole('button', { name: 'Terminate', exact: true }).click()
    await expect(page.getByText('Preparing to terminate')).toBeVisible()
    await page
      .getByRole('link', {
        name: 'Notify Agreement Holder of agreement termination',
        exact: true
      })
      .click()
    await page.getByRole('radio', { name: 'Confirm', exact: true }).check()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()

    await page.locator('input[value="TERMINATE_AGREEMENT"]').check()
    const terminationComment = page.locator('#TERMINATE_AGREEMENT-comment')
    if (await terminationComment.count()) {
      await terminationComment.fill('Terminate agreement')
    }
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await page.getByRole('radio', { name: 'Yes', exact: true }).check()
    await page.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expectCaseStatus(page, referenceNumber, 'Terminated')
  })
})
