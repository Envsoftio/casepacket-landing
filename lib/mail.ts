import { mkdir, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import Handlebars from 'handlebars'
import nodemailer, { type SendMailOptions } from 'nodemailer'

type AccountEmail =
  | { kind: 'password-reset' | 'computer-added' | 'desktop-download-link' }
  | { kind: 'verification'; code: string }
  | { kind: 'welcome'; organisationName?: string }
  | { kind: 'invitation' | 'ownership-transfer'; organisationName: string }

function accountEmailContent(email: AccountEmail) {
  switch (email.kind) {
    case 'desktop-download-link':
      return {
        subject: 'Download CasePacket on your computer',
        preheader: 'Open your download page when you are back at your computer.',
        heading: 'Download CasePacket',
        message:
          'Open this link on your Windows computer, then sign in to get CasePacket from the Microsoft Store.',
        action: 'Open your download page',
        footer:
          'You received this email because you asked CasePacket to send you the download link.',
      }
    case 'computer-added':
      return {
        subject: 'A computer was added to CasePacket',
        preheader: 'Review computers with access to your workspace.',
        heading: 'New CasePacket computer',
        message: 'Your account registered a computer for desktop access.',
        action: 'Review computers',
        footer:
          'If you don’t recognise this computer, remove it from your workspace and contact support.',
      }
    case 'verification':
      return {
        subject: 'Verify your CasePacket email',
        preheader: 'Finish setting up your CasePacket account.',
        heading: 'Verify your email address',
        message:
          'Enter this code in CasePacket, or use the button below. The code expires in 15 minutes.',
        code: email.code,
        action: 'Confirm email',
        footer: 'If you didn’t create a CasePacket account, you can ignore this email.',
      }
    case 'password-reset':
      return {
        subject: 'Reset your CasePacket password',
        preheader: 'Choose a new password for your CasePacket account.',
        heading: 'Reset your password',
        message: 'We received a request to reset the password for your CasePacket account.',
        action: 'Choose a new password',
        footer: 'If you didn’t request a password reset, you can ignore this email.',
      }
    case 'welcome':
      return {
        subject: 'Welcome to CasePacket',
        preheader: 'Your email is verified. Open your workspace to get started.',
        heading: 'Welcome to CasePacket',
        message: email.organisationName
          ? `Your workspace for ${email.organisationName} is ready. Your free trial starts when you open CasePacket on your computer.`
          : 'Your email address is verified and your account is ready. Sign in to download CasePacket and start organising case papers, making scans searchable, and building indexed court bundles on your computer.',
        action: 'Open your workspace',
        footer: 'For help getting started, open Support in your CasePacket workspace.',
      }
    case 'invitation':
      return {
        subject: `Invitation to ${email.organisationName}`,
        preheader: 'A chamber or firm has invited you to join CasePacket.',
        heading: 'Join a chamber or firm',
        message: 'You’ve been invited to join this chamber or firm in CasePacket.',
        action: 'Review invitation',
        footer: 'If you weren’t expecting this invitation, you can ignore this email.',
        organisationName: email.organisationName,
      }
    case 'ownership-transfer':
      return {
        subject: `Ownership transfer for ${email.organisationName}`,
        preheader: 'Review a request to become the owner of a CasePacket workspace.',
        heading: 'Review ownership transfer',
        message:
          'If you accept, you’ll become the workspace owner and the current owner will become an admin.',
        action: 'Review transfer',
        footer: 'If you weren’t expecting this request, contact the current workspace owner.',
        organisationName: email.organisationName,
      }
  }
}

type AccountEmailTemplate = ReturnType<typeof accountEmailContent> & { origin: string; url: string }
let compiledTemplate: Handlebars.TemplateDelegate<AccountEmailTemplate> | undefined

async function renderAccountEmail(data: AccountEmailTemplate) {
  if (compiledTemplate) return compiledTemplate(data)

  // Load Nitro storage only when sending so the Better Auth CLI can import its config.
  const { useStorage } = await import('nitropack/runtime')
  const source = await useStorage('assets:server').getItem<string>('email/account-email.hbs')
  if (!source) throw new Error('Account email template is missing')

  const template = Handlebars.compile<AccountEmailTemplate>(source)
  const html = template(data)
  if (process.env.NODE_ENV === 'production') compiledTemplate = template
  return html
}

export async function sendAccountEmail(to: string, url: string, email: AccountEmail) {
  const password = process.env.ZEPTOMAIL_SMTP_PASSWORD?.trim()
  const from = process.env.ZEPTOMAIL_FROM?.trim()
  const useSmtp = process.env.NODE_ENV === 'production' || Boolean(password || from)
  if (useSmtp && (!password || !from)) {
    throw new Error('ZEPTOMAIL_SMTP_PASSWORD and ZEPTOMAIL_FROM are required')
  }

  const actionUrl = new URL(url)
  if (actionUrl.protocol !== 'https:' && actionUrl.protocol !== 'http:') {
    throw new Error('Account email action must be an HTTP or HTTPS URL')
  }
  const content = accountEmailContent(email)
  const { subject, heading, message, organisationName, code, action, footer } = content
  const html = await renderAccountEmail({ ...content, origin: actionUrl.origin, url })
  const text =
    [heading, message, code, organisationName, `${action}\n${url}`, footer]
      .filter(Boolean)
      .join('\n\n') + '\n'

  if (password && from) {
    await sendSmtpMail(from, password, { to, subject, html, text })
    return
  }

  const directory = join(process.cwd(), '.data', 'mail-preview')
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await writeFile(
    join(directory, `${Date.now()}-${randomUUID()}.json`),
    JSON.stringify({ to, subject, url, html, text }),
    { mode: 0o600 },
  )
}

async function sendSmtpMail(
  from: string,
  password: string,
  message: Pick<SendMailOptions, 'to' | 'subject' | 'html' | 'text'>,
) {
  const transport = nodemailer.createTransport({
    host: 'smtp.zeptomail.com',
    port: 587,
    secure: false,
    requireTLS: true,
    auth: { user: 'emailapikey', pass: password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  })
  try {
    await transport.sendMail({
      ...message,
      from: { address: from, name: 'CasePacket' },
      headers: {
        'X-TM-OPEN-TRACK': 'false',
        'X-TM-CLICK-TRACK': 'false',
      },
    })
  } catch (error) {
    const responseCode =
      error instanceof Error && 'responseCode' in error ? error.responseCode : undefined
    if (typeof responseCode === 'number')
      throw new Error(`ZeptoMail rejected email (SMTP ${responseCode})`)
    throw new Error('Could not send email through ZeptoMail SMTP')
  }
}

export async function sendTrialReminder(to: string, subject: string, text: string) {
  const password = process.env.ZEPTOMAIL_SMTP_PASSWORD?.trim()
  const from = process.env.ZEPTOMAIL_FROM?.trim()
  if (!password || !from) throw new Error('Trial reminder SMTP is not configured')
  await sendSmtpMail(from, password, { to: { address: to, name: '' }, subject, text })
}
