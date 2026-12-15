import { expect, test } from '@playwright/test'
import { getCaseworkingUrl } from '../support/serviceUrls.js'
import { signInToCaseworking } from './support/caseworking-auth.js'
import {
  expectGrantStatus,
  submitGrantAmendment,
  submitGrantApplication
} from './support/gas-api.js'

const grantCode = 'frps-private-beta'

async function openCase(page, clientRef) {
  await signInToCaseworking(page)
  await page.goto(getCaseworkingUrl())
  const caseLink = page.getByRole('link', { name: clientRef, exact: true })
  await expect(caseLink).toBeVisible({ timeout: 60000 })
  await caseLink.click()
}

async function decide(page, code) {
  await page.locator(`input[value="${code}"]`).check()
  const comment = page.locator(`#${code}-comment`)
  if (await comment.count()) {
    await comment.fill(`Playwright ${code}`)
  }
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
}

async function completeTask(page, taskName, outcome) {
  const taskLink = page.getByRole('link', { name: taskName, exact: true })
  if (
    taskName === 'Check draft funding agreement' ||
    taskName === 'Notify customer that agreement is ready'
  ) {
    await expect
      .poll(
        async () => {
          if (await taskLink.isVisible()) {
            return true
          }
          await page.reload()
          return taskLink.isVisible()
        },
        {
          timeout: 60000,
          intervals: [1000],
          message: `Task "${taskName}" did not appear after page reloads`
        }
      )
      .toBe(true)
  } else {
    await expect(taskLink).toBeVisible({ timeout: 30000 })
  }
  await taskLink.click()
  const radio = page.getByRole('radio', { name: outcome, exact: true })
  await radio.check()
  const comment = page.locator(
    `#conditional-${await radio.getAttribute('id')} textarea`
  )
  if (await comment.count()) {
    await comment.fill(taskName)
  }
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()
}

async function completeReview(page) {
  for (const taskName of [
    'Check customer details',
    'Review land parcel rule checks',
    'Check if any land parcels are within an SSSI',
    'Check payment amount',
    'Review scheme budget as a finance officer'
  ]) {
    await completeTask(page, taskName, 'Accept')
  }
}

async function completeAgreementTasks(page) {
  await completeTask(page, 'Check draft funding agreement', 'Confirm')
  await completeTask(page, 'Notify customer that agreement is ready', 'Confirm')
  await decide(page, 'AGREEMENT_SENT')
}

async function prepareCase(page, clientRef, status) {
  await openCase(page, clientRef)

  if (status === 'received') {
    return
  }

  if (status === 'in review') {
    await page.getByRole('button', { name: 'Start', exact: true }).click()
    return
  }

  await page.getByRole('button', { name: 'Start', exact: true }).click()

  if (status === 'on hold') {
    await decide(page, 'PUT_ON_HOLD')
    return
  }

  if (status === 'rejected') {
    await decide(page, 'REJECT_APPLICATION')
    return
  }

  if (status === 'withdrawn') {
    await decide(page, 'WITHDRAW_APPLICATION')
    return
  }

  await completeReview(page)
  await decide(page, 'APPROVE_APPLICATION')

  if (status === 'agreement offered') {
    await completeAgreementTasks(page)
  }
}

for (const status of [
  'received',
  'in review',
  'on hold',
  'rejected',
  'withdrawn',
  'agreement drafted',
  'agreement offered'
]) {
  test(`rejects an amendment while a case is ${status}`, async ({
    page,
    request
  }) => {
    const { clientRef } = await submitGrantApplication(request, grantCode)
    await prepareCase(page, clientRef, status)

    const response = await submitGrantAmendment(request, grantCode, clientRef)
    expect(response.status).toBe(409)
  })
}

test('accepts an amendment after returning an application to the customer', async ({
  page,
  request
}) => {
  const { clientRef } = await submitGrantApplication(request, grantCode)
  await openCase(page, clientRef)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await decide(page, 'RETURN_TO_CUSTOMER')
  await page.locator('input[value="yes"]').check()
  await page.getByRole('button', { name: 'Confirm', exact: true }).click()

  await expectGrantStatus(request, grantCode, clientRef, {
    phase: 'PRE_AWARD',
    stage: 'REVIEW_APPLICATION',
    status: 'APPLICATION_AMEND',
    grantCode
  })

  const amendment = await submitGrantAmendment(request, grantCode, clientRef)
  expect(amendment.status).toBe(204)
  await expectGrantStatus(request, grantCode, amendment.clientRef, {
    phase: 'PRE_AWARD',
    stage: 'REVIEW_APPLICATION',
    status: 'APPLICATION_RECEIVED',
    grantCode
  })
})
