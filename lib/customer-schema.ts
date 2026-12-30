import { sql } from 'drizzle-orm'
import {
  sqliteTable,
  text,
  integer,
  primaryKey,
  foreignKey,
  index,
  uniqueIndex,
  check,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core'
import { user } from './auth-schema'

export const customerAccount = sqliteTable('customer_account', {
  id: text('id').primaryKey(),
  accountType: text('account_type', { enum: ['personal', 'organisation'] }).notNull(),
  name: text('name').notNull(),
  personalOwnerUserId: text('personal_owner_user_id')
    .unique()
    .references(() => user.id),
  createdAt: integer('created_at').notNull(),
})

export const accountMembership = sqliteTable(
  'account_membership',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['owner', 'admin', 'billing_manager', 'member'] }).notNull(),
    createdAt: integer('created_at').notNull(),
    trialJoinedAt: integer('trial_joined_at'),
    cloudCapMilli: integer('cloud_cap_milli'),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.userId] }),
    index('account_membership_user_idx').on(table.userId),
  ],
)

export const staffAccess = sqliteTable('staff_access', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  role: text('role', {
    enum: ['super_admin', 'support_operator', 'billing_operator', 'product_analyst'],
  }).notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
})

export const auditEvent = sqliteTable(
  'audit_event',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id'),
    actorUserId: text('actor_user_id').references(() => user.id),
    eventType: text('event_type').notNull(),
    subjectType: text('subject_type').notNull(),
    subjectId: text('subject_id').notNull(),
    eventDetail: text('event_detail').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('audit_event_account_created_idx').on(table.accountId, table.createdAt),
    index('audit_event_actor_type_created_idx').on(
      table.actorUserId,
      table.eventType,
      table.createdAt,
    ),
  ],
)

export const organisationInvitation = sqliteTable(
  'organisation_invitation',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    inviteeEmail: text('invitee_email').notNull(),
    invitedRole: text('invited_role', {
      enum: ['owner', 'admin', 'billing_manager', 'member'],
    }).notNull(),
    invitationType: text('invitation_type', { enum: ['member', 'transfer'] }).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    invitationStatus: text('invitation_status', {
      enum: ['pending', 'accepted', 'revoked'],
    }).notNull(),
    invitedByUserId: text('invited_by_user_id')
      .notNull()
      .references(() => user.id),
    transferRecipientUserId: text('transfer_recipient_user_id').references(() => user.id),
    acceptedByUserId: text('accepted_by_user_id').references(() => user.id),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    acceptedAt: integer('accepted_at'),
    revokedAt: integer('revoked_at'),
  },
  (table) => [
    index('organisation_invitation_account_idx').on(table.accountId, table.invitationStatus),
    index('organisation_invitation_inviter_created_idx').on(table.invitedByUserId, table.createdAt),
    index('organisation_invitation_invitee_idx').on(table.inviteeEmail, table.invitationStatus),
  ],
)

export const supportTicket = sqliteTable(
  'support_ticket',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => user.id),
    category: text('category', { enum: ['question', 'bug', 'billing', 'feedback'] }).notNull(),
    subject: text('subject').notNull(),
    status: text('status', {
      enum: ['open', 'awaiting_support', 'awaiting_customer', 'resolved', 'closed'],
    }).notNull(),
    creationKey: text('creation_key').notNull().unique(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('support_ticket_creator_idx').on(table.accountId, table.createdByUserId, table.updatedAt),
    index('support_ticket_updated_idx').on(table.updatedAt),
  ],
)

export const supportMessage = sqliteTable(
  'support_message',
  {
    id: text('id').primaryKey(),
    ticketId: text('ticket_id')
      .notNull()
      .references(() => supportTicket.id),
    authorUserId: text('author_user_id')
      .notNull()
      .references(() => user.id),
    authorType: text('author_type', { enum: ['customer', 'staff'] }).notNull(),
    body: text('body').notNull(),
    submissionKey: text('submission_key').notNull().unique(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('support_message_ticket_idx').on(table.ticketId, table.createdAt)],
)

export const serviceFailureCount = sqliteTable(
  'service_failure_count',
  {
    hourStartedAt: integer('hour_started_at').notNull(),
    statusCode: integer('status_code').notNull(),
    requestCount: integer('request_count').notNull(),
  },
  (table) => [primaryKey({ columns: [table.hourStartedAt, table.statusCode] })],
)

export const licencePlan = sqliteTable('licence_plan', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  accountType: text('account_type', { enum: ['personal', 'organisation'] }).notNull(),
  monthlyPrice: integer('monthly_device_price').notNull(),
  cloudPass: text('cloud_pass'),
  minimumDevices: integer('minimum_devices').notNull().default(1),
  status: text('status', { enum: ['draft', 'published', 'archived'] }).notNull(),
  revision: integer('revision').notNull().default(1),
  createdAt: integer('created_at').notNull(),
})

export const prepaidDiscount = sqliteTable(
  'prepaid_discount',
  {
    id: text('id').primaryKey(),
    minimumMonths: integer('minimum_months').notNull().unique(),
    discountPercent: integer('discount_percent').notNull(),
    revision: integer('revision').notNull().default(1),
  },
  (table) => [
    check('prepaid_discount_months_range', sql`${table.minimumMonths} BETWEEN 1 AND 12`),
    check('prepaid_discount_percent_range', sql`${table.discountPercent} BETWEEN 1 AND 99`),
  ],
)

export const couponOffer = sqliteTable('coupon_offer', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  discountAmount: integer('discount_amount').notNull(),
  status: text('status', { enum: ['draft', 'published', 'paused'] }).notNull(),
  planId: text('plan_id').references(() => licencePlan.id),
  audience: text('audience', { enum: ['personal', 'organisation'] }),
  accessMonths: integer('access_months'),
  purchaseKind: text('purchase_kind', { enum: ['first', 'renewal'] }),
  startsAt: integer('starts_at'),
  endsAt: integer('ends_at'),
  redemptionLimit: integer('redemption_limit'),
  revision: integer('revision').notNull().default(1),
})

export const licencePurchase = sqliteTable(
  'licence_purchase',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    buyerId: text('buyer_id')
      .notNull()
      .references(() => user.id),
    planId: text('plan_id')
      .notNull()
      .references(() => licencePlan.id),
    planRevision: integer('plan_revision').notNull(),
    planName: text('plan_name').notNull(),
    cloudPass: text('cloud_pass'),
    monthlyCloudCredits: integer('monthly_cloud_credits').notNull().default(0),
    unitPrice: integer('unit_price').notNull(),
    totalAmount: integer('total_amount'),
    quantity: integer('quantity').notNull(),
    accessMonths: integer('access_months').notNull().default(1),
    discountPercent: integer('discount_percent').notNull().default(0),
    couponOfferId: text('coupon_offer_id').references(() => couponOffer.id),
    couponOfferRevision: integer('coupon_offer_revision'),
    couponCode: text('coupon_code'),
    couponDiscount: integer('coupon_discount').notNull().default(0),
    status: text('status', { enum: ['pending', 'paid', 'expired'] }).notNull(),
    linkId: text('link_id').unique(),
    paymentId: text('payment_id').unique(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    paidFrom: integer('paid_from'),
    paidThrough: integer('paid_through'),
  },
  (table) => [
    uniqueIndex('licence_purchase_pending_idx')
      .on(table.accountId)
      .where(sql`${table.status} = 'pending'`),
    index('licence_purchase_account_idx').on(table.accountId, table.paidThrough),
    index('licence_purchase_coupon_idx').on(table.couponOfferId, table.status),
  ],
)

export const licenceTerm = sqliteTable(
  'licence_term',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    seatQuantity: integer('seat_quantity').notNull(),
    startsAt: integer('starts_at').notNull(),
    endsAt: integer('ends_at').notNull(),
    source: text('source', { enum: ['staff_grant', 'purchase'] }).notNull(),
    reference: text('reference').notNull(),
    reason: text('reason').notNull(),
    createdByUserId: text('created_by_user_id')
      .notNull()
      .references(() => user.id),
    createdAt: integer('created_at').notNull(),
    supersedesId: text('supersedes_id')
      .unique()
      .references((): AnySQLiteColumn => licenceTerm.id),
    purchaseId: text('purchase_id')
      .unique()
      .references(() => licencePurchase.id),
    revokedAt: integer('revoked_at'),
    revocationReason: text('revocation_reason'),
  },
  (table) => [
    index('licence_term_account_period_idx').on(table.accountId, table.startsAt, table.endsAt),
    check('licence_term_quantity_check', sql`${table.seatQuantity} BETWEEN 1 AND 100`),
    check('licence_term_dates_check', sql`${table.endsAt} > ${table.startsAt}`),
    check('licence_term_source_check', sql`${table.source} IN ('staff_grant','purchase')`),
    check(
      'licence_term_revocation_check',
      sql`(${table.revokedAt} IS NULL) = (${table.revocationReason} IS NULL)`,
    ),
  ],
)

export const licenceSeatAssignment = sqliteTable(
  'licence_seat_assignment',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    generation: integer('generation').notNull(),
    assignedAt: integer('assigned_at').notNull(),
    assignedByUserId: text('assigned_by_user_id')
      .notNull()
      .references(() => user.id),
    endedAt: integer('ended_at'),
  },
  (table) => [
    uniqueIndex('licence_seat_current_idx')
      .on(table.accountId, table.userId)
      .where(sql`${table.endedAt} IS NULL`),
    index('licence_seat_history_idx').on(table.accountId, table.userId, table.generation),
    check('licence_seat_generation_check', sql`${table.generation} >= 1`),
  ],
)

export const licenceComputer = sqliteTable(
  'licence_computer',
  {
    id: text('id').primaryKey(),
    scopeId: text('scope_id').notNull(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    assignmentId: text('assignment_id').references(() => licenceSeatAssignment.id),
    grantKind: text('grant_kind', { enum: ['trial', 'licence'] }).notNull(),
    publicKey: text('public_key').notNull(),
    algorithm: text('algorithm').notNull(),
    keyThumbprint: text('key_thumbprint').notNull(),
    platform: text('platform').notNull(),
    label: text('label').notNull(),
    registeredAt: integer('registered_at').notNull(),
    lastVerifiedAt: integer('last_verified_at').notNull(),
    nextCheckAt: integer('next_check_at').notNull(),
    isReplacement: integer('is_replacement', { mode: 'boolean' }).notNull().default(false),
    generation: integer('generation').notNull().default(1),
    removedAt: integer('removed_at'),
    removalReason: text('removal_reason'),
  },
  (table) => [
    uniqueIndex('licence_computer_scope_key_idx').on(table.scopeId, table.keyThumbprint),
    index('licence_computer_account_idx').on(table.accountId, table.userId, table.registeredAt),
    check('licence_computer_kind_check', sql`${table.grantKind} IN ('trial','licence')`),
  ],
)

export const licenceComputerChallenge = sqliteTable(
  'licence_computer_challenge',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    nonce: text('nonce').notNull(),
    publicKey: text('public_key').notNull(),
    platform: text('platform').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
  },
  (table) => [
    index('licence_computer_challenge_expiry_idx').on(table.expiresAt),
    index('licence_computer_challenge_account_idx').on(table.accountId, table.userId),
  ],
)

export const licenceComputerReplacementApproval = sqliteTable(
  'licence_computer_replacement_approval',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    approvedByUserId: text('approved_by_user_id')
      .notNull()
      .references(() => user.id),
    reason: text('reason').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
  },
  (table) => [
    index('licence_computer_replacement_account_idx').on(
      table.accountId,
      table.userId,
      table.expiresAt,
    ),
  ],
)

export const licenceTrial = sqliteTable(
  'licence_trial',
  {
    accountId: text('account_id')
      .primaryKey()
      .references(() => customerAccount.id),
    startedByUserId: text('started_by_user_id')
      .notNull()
      .references(() => user.id),
    startedAt: integer('started_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (table) => [index('licence_trial_person_idx').on(table.startedByUserId)],
)

export const desktopDownload = sqliteTable(
  'desktop_download',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').references(() => customerAccount.id, { onDelete: 'set null' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    version: text('version').notNull(),
    requestedAt: integer('requested_at').notNull(),
  },
  (table) => [
    index('desktop_download_requested_idx').on(table.requestedAt, table.id),
    index('desktop_download_account_user_idx').on(table.accountId, table.userId),
  ],
)

export const vaultRecoveryKey = sqliteTable(
  'vault_recovery_key',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    // Preserve firm backup access after the creator's login is deleted.
    userId: text('user_id').notNull(),
    vaultId: text('vault_id').notNull(),
    ciphertext: text('ciphertext').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.userId, table.vaultId] })],
)

export const aiModel = sqliteTable(
  'ai_model',
  {
    id: text('id').primaryKey().notNull(),
    recordType: text('record_type', { enum: ['model', 'release'] })
      .notNull()
      .default('model'),
    name: text('name'),
    mode: text('mode'),
    artifactUrl: text('artifact_url'),
    artifactRevision: text('artifact_revision'),
    artifactBytes: integer('artifact_bytes'),
    artifactSha256: text('artifact_sha256'),
    artifactLicense: text('artifact_license'),
    revision: integer('revision'),
    downloadsEnabled: integer('downloads_enabled', { mode: 'boolean' }),
    downloadsUpdatedAt: integer('downloads_updated_at'),
    downloadsUpdatedByUserId: text('downloads_updated_by_user_id').references(() => user.id),
    executionEnabled: integer('execution_enabled', { mode: 'boolean' }),
    executionUpdatedAt: integer('execution_updated_at'),
    executionUpdatedByUserId: text('execution_updated_by_user_id').references(() => user.id),
    modelId: text('model_id').references((): AnySQLiteColumn => aiModel.id),
    sha256: text('sha256').unique(),
    sourceRevision: text('source_revision'),
    bytes: integer('bytes'),
    sourceUrl: text('source_url'),
    license: text('license'),
    firstPublishedAt: integer('first_published_at'),
    desktopTier: text('desktop_tier', {
      enum: ['essential', 'balanced', 'advanced', 'professional', 'search'],
    }),
    desktopName: text('desktop_name'),
    desktopPublishedAt: integer('desktop_published_at'),
    revoked: integer('revoked', { mode: 'boolean' }).notNull().default(false),
    replacementVariantId: text('replacement_variant_id').references(
      (): AnySQLiteColumn => aiCatalogVariant.id,
    ),
  },
  (table) => [
    index('ai_model_release_history_idx')
      .on(table.modelId, table.desktopPublishedAt)
      .where(sql`${table.recordType} = 'release'`),
    check(
      'ai_model_ocr_execution_check',
      sql`${table.executionEnabled} IS NULL OR (
        ${table.id} = 'ocr:paddleocr-vl-1.6' AND ${table.executionEnabled} IN (0, 1)
      )`,
    ),
    check(
      'ai_model_record_type_check',
      sql`
      (${table.recordType} = 'model' AND ${table.id} NOT GLOB 'release:*'
        AND ${table.name} IS NOT NULL AND ${table.mode} IS NOT NULL AND ${table.revision} IS NOT NULL
        AND ${table.modelId} IS NULL AND ${table.sha256} IS NULL AND ${table.sourceRevision} IS NULL
        AND ${table.bytes} IS NULL AND ${table.sourceUrl} IS NULL AND ${table.license} IS NULL
        AND ${table.firstPublishedAt} IS NULL AND ${table.desktopTier} IS NULL AND ${table.desktopName} IS NULL
        AND ${table.desktopPublishedAt} IS NULL AND ${table.revoked} = 0 AND ${table.replacementVariantId} IS NULL)
      OR
      (${table.recordType} = 'release' AND ${table.sha256} IS NOT NULL AND ${table.id} = 'release:' || ${table.sha256}
        AND ${table.modelId} IS NOT NULL AND ${table.modelId} NOT GLOB 'release:*' AND ${table.sourceRevision} IS NOT NULL
        AND ${table.bytes} IS NOT NULL AND ${table.sourceUrl} IS NOT NULL AND ${table.license} IS NOT NULL
        AND ${table.name} IS NULL AND ${table.mode} IS NULL AND ${table.revision} IS NULL AND ${table.artifactUrl} IS NULL
        AND ${table.artifactRevision} IS NULL AND ${table.artifactBytes} IS NULL AND ${table.artifactSha256} IS NULL
        AND ${table.artifactLicense} IS NULL AND ${table.downloadsEnabled} IS NULL
        AND ${table.downloadsUpdatedAt} IS NULL AND ${table.downloadsUpdatedByUserId} IS NULL)
    `,
    ),
  ],
)

export const aiHealthAlert = sqliteTable(
  'ai_health_alert',
  {
    metric: text('metric').notNull(),
    hour: integer('hour').notNull(),
    eventCount: integer('event_count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.metric, table.hour] }),
    index('ai_health_alert_hour_idx').on(table.hour),
  ],
)

export const aiReportingInstallation = sqliteTable(
  'ai_reporting_installation',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    enabled: integer('enabled', { mode: 'boolean' }).notNull(),
    featureActivity: integer('feature_activity', { mode: 'boolean' }).notNull().default(false),
    diagnostics: integer('diagnostics', { mode: 'boolean' }).notNull().default(true),
    firstReportedAt: integer('first_reported_at'),
    firstOpenedAt: integer('first_opened_at'),
    appVersion: text('app_version'),
    appPlatform: text('app_platform'),
    stateSequence: integer('state_sequence'),
    stateReceivedAt: integer('state_received_at'),
    firstMatterSeenAt: integer('first_matter_seen_at'),
    matters: integer('matters'),
    mattersArchived: integer('matters_archived'),
    mattersEverCreated: integer('matters_ever_created'),
    documents: integer('documents'),
    pages: integer('pages'),
    bundles: integer('bundles'),
    lastReportedAt: integer('last_reported_at'),
    enrollmentSource: text('enrollment_source', {
      enum: ['legacy', 'explicit', 'default', 'required'],
    })
      .notNull()
      .default('legacy'),
    consentVersion: integer('consent_version').notNull(),
    ingestHour: integer('ingest_hour').notNull().default(0),
    ingestBatches: integer('ingest_batches').notNull().default(0),
    rejectedEvents: integer('rejected_events').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
    inventoryConsentVersion: integer('inventory_consent_version'),
    inventorySequence: integer('inventory_sequence'),
    inventoryHour: integer('inventory_hour'),
    inventoryReceivedAt: integer('inventory_received_at'),
    inventoryAiEnabled: integer('inventory_ai_enabled', { mode: 'boolean' }),
    inventoryPlatform: text('inventory_platform', {
      enum: ['macos-arm64', 'macos-x64', 'windows-x64', 'linux-x64'],
    }),
    inventoryReleases: text('inventory_releases'),
  },
  (table) => [
    index('ai_reporting_account_idx').on(table.accountId, table.userId),
    index('ai_reporting_inventory_retention_idx')
      .on(table.inventoryReceivedAt)
      .where(sql`${table.inventoryReceivedAt} IS NOT NULL`),
  ],
)

export const aiReportingOptOut = sqliteTable(
  'ai_reporting_opt_out',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.userId] })],
)

export const aiReportingGpuCheck = sqliteTable(
  'ai_reporting_gpu_check',
  {
    installationId: text('installation_id')
      .notNull()
      .references(() => aiReportingInstallation.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    hour: integer('hour').notNull(),
    receivedAt: integer('received_at').notNull(),
    report: text('report').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.installationId, table.id] }),
    index('ai_reporting_gpu_check_received_idx').on(table.receivedAt),
    index('ai_reporting_gpu_check_hour_idx').on(table.hour),
    check(
      'ai_reporting_gpu_check_report_size',
      sql`length(${table.report}) <= 6500 AND json_valid(${table.report})`,
    ),
  ],
)

export const aiReportingEvent = sqliteTable(
  'ai_reporting_event',
  {
    installationId: text('installation_id')
      .notNull()
      .references(() => aiReportingInstallation.id, { onDelete: 'cascade' }),
    reason: text('reason'),
    id: text('id').notNull(),
    modelId: text('model_id').notNull(),
    kind: text('kind', {
      enum: [
        'installed',
        'removed',
        'test_passed',
        'test_failed',
        'resource_wait',
        'download_started',
        'download_cancelled',
        'download_network',
        'download_storage',
        'download_integrity',
        'download_source',
        'download_policy',
        'download_failed',
        'job_requested',
        'job_terminal',
        'review_counts',
        'reporting_gap',
        'app_foreground',
        'app_feature',
      ],
    }).notNull(),
    hour: integer('hour').notNull(),
    receivedAt: integer('received_at').notNull(),
    jobId: text('job_id'),
    feature: text('feature'),
    outcome: text('outcome', { enum: ['completed', 'partial', 'cancelled', 'deferred', 'failed'] }),
    durationMs: integer('duration_ms'),
    executed: integer('executed', { mode: 'boolean' }),
    usedModels: text('used_models'),
    fallback: integer('fallback', { mode: 'boolean' }),
    executionKind: text('execution_kind', { enum: ['deterministic', 'cached'] }),
    reviewAccepted: integer('review_accepted'),
    reviewEdited: integer('review_edited'),
    reviewRejected: integer('review_rejected'),
    droppedEvents: integer('dropped_events'),
  },
  (table) => [
    primaryKey({ columns: [table.installationId, table.id] }),
    index('ai_reporting_retention_idx').on(table.receivedAt),
    index('ai_reporting_hour_idx').on(table.hour),
    uniqueIndex('ai_reporting_logical_job_idx').on(table.installationId, table.jobId, table.kind),
    index('ai_reporting_feature_hour_idx').on(table.feature, table.hour),
  ],
)

export const aiReportingModelAttempt = sqliteTable(
  'ai_reporting_model_attempt',
  {
    installationId: text('installation_id')
      .notNull()
      .references(() => aiReportingInstallation.id, { onDelete: 'cascade' }),
    id: text('id').notNull(),
    jobId: text('job_id').notNull(),
    feature: text('feature').notNull(),
    modelId: text('model_id').notNull(),
    releaseSha256: text('release_sha256').notNull(),
    backend: text('backend', { enum: ['cpu', 'metal', 'vulkan'] }).notNull(),
    outcome: text('outcome', {
      enum: ['completed', 'failed', 'cancelled', 'resource_pressure', 'timed_out'],
    }).notNull(),
    hour: integer('hour').notNull(),
    receivedAt: integer('received_at').notNull(),
    durationMs: integer('duration_ms').notNull(),
    loadMs: integer('load_ms'),
    loaded: integer('loaded', { mode: 'boolean' }),
    inferenceMs: integer('inference_ms'),
    promptTokens: integer('prompt_tokens'),
    generatedTokens: integer('generated_tokens'),
  },
  (table) => [
    primaryKey({ columns: [table.installationId, table.id] }),
    index('ai_reporting_attempt_retention_idx').on(table.receivedAt),
    index('ai_reporting_attempt_hour_idx').on(table.hour),
  ],
)

export const aiReportingDailyUsage = sqliteTable(
  'ai_reporting_daily_usage',
  {
    installationId: text('installation_id')
      .notNull()
      .references(() => aiReportingInstallation.id, { onDelete: 'cascade' }),
    day: integer('day').notNull(),
    feature: text('feature').notNull(),
    requested: integer('requested').notNull(),
    terminal: integer('terminal').notNull(),
    executed: integer('executed').notNull(),
    completed: integer('completed').notNull(),
    partial: integer('partial').notNull(),
    cancelled: integer('cancelled').notNull(),
    deferred: integer('deferred').notNull(),
    failed: integer('failed').notNull(),
    fallback: integer('fallback').notNull(),
    deterministic: integer('deterministic').notNull().default(0),
    cached: integer('cached').notNull().default(0),
    reviewAccepted: integer('review_accepted').notNull().default(0),
    reviewEdited: integer('review_edited').notNull().default(0),
    reviewRejected: integer('review_rejected').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.installationId, table.day, table.feature] }),
    index('ai_reporting_daily_retention_idx').on(table.day),
  ],
)

export const aiCatalogHead = sqliteTable(
  'ai_catalog_head',
  {
    id: integer('id').primaryKey(),
    sequence: integer('sequence').notNull(),
    issuedAt: integer('issued_at').notNull(),
  },
  (table) => [check('ai_catalog_head_singleton', sql`${table.id} = 1`)],
)

export const aiCatalogVariant = sqliteTable(
  'ai_catalog_variant',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id').notNull(),
    sha256: text('sha256')
      .notNull()
      .references(() => aiModel.sha256),
    tier: text('tier').notNull(),
    name: text('name').notNull(),
    platform: text('platform').notNull(),
    backend: text('backend', { enum: ['metal', 'cpu', 'vulkan'] }).notNull(),
    quantization: text('quantization', {
      enum: ['Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'IQ4_XS'],
    }).notNull(),
    profile: text('profile').notNull(),
    engineLabel: text('engine_label'),
    contextTokens: integer('context_tokens'),
    kvBytesPerToken: integer('kv_bytes_per_token'),
    minAvailableBytes: integer('min_available_bytes'),
    gpuMinBytes: integer('gpu_min_bytes'),
    cpuOk: integer('cpu_ok', { mode: 'boolean' }),
    gateResults: text('gate_results'),
    evalRunId: text('eval_run_id'),
    channel: text('channel', { enum: ['pilot', 'stable'] }).notNull(),
    state: text('state', {
      enum: ['draft', 'approved', 'published', 'retired', 'revoked'],
    }).notNull(),
    legacy: integer('legacy').notNull().default(0),
    author: text('author').references(() => user.id),
    approvedBy: text('approved_by').references(() => user.id),
    publishedAt: integer('published_at'),
  },
  (table) => [
    uniqueIndex('ai_catalog_variant_release_device_channel').on(
      table.sha256,
      table.tier,
      table.platform,
      table.backend,
      table.channel,
    ),
    check('ai_catalog_variant_backend', sql`${table.backend} IN ('metal', 'cpu', 'vulkan')`),
    check(
      'ai_catalog_variant_quantization',
      sql`${table.quantization} IN ('Q4_K_M', 'Q5_K_M', 'Q6_K', 'Q8_0', 'IQ4_XS')`,
    ),
    check('ai_catalog_variant_profile', sql`json_valid(${table.profile})`),
    check('ai_catalog_engine_label', sql`length(trim(${table.engineLabel})) BETWEEN 1 AND 80`),
    check('ai_catalog_context_tokens', sql`${table.contextTokens} BETWEEN 128 AND 32768`),
    check('ai_catalog_kv_bytes', sql`${table.kvBytesPerToken} BETWEEN 0 AND 16777216`),
    check('ai_catalog_min_available', sql`${table.minAvailableBytes} BETWEEN 1 AND 549755813888`),
    check('ai_catalog_gpu_min', sql`${table.gpuMinBytes} BETWEEN 0 AND 549755813888`),
    check('ai_catalog_cpu_ok', sql`${table.cpuOk} IN (0, 1)`),
    check(
      'ai_catalog_gate_results',
      sql`json_valid(${table.gateResults}) AND json_type(${table.gateResults}) = 'object'`,
    ),
    check('ai_catalog_eval_run', sql`length(${table.evalRunId}) BETWEEN 1 AND 128`),
    check('ai_catalog_variant_channel', sql`${table.channel} IN ('pilot', 'stable')`),
    check(
      'ai_catalog_variant_state',
      sql`${table.state} IN ('draft', 'approved', 'published', 'retired', 'revoked')`,
    ),
  ],
)

export const emailDomainRule = sqliteTable('email_domain_rule', {
  domain: text('domain').primaryKey().notNull(),
  rule: text('rule', { enum: ['allow', 'block'] }).notNull(),
  reason: text('reason').notNull(),
  createdByUserId: text('created_by_user_id')
    .notNull()
    .references(() => user.id),
  createdAt: integer('created_at').notNull(),
})

export const emailDomainRefusal = sqliteTable(
  'email_domain_refusal',
  {
    id: text('id').primaryKey().notNull(),
    domain: text('domain').notNull(),
    reason: text('reason', { enum: ['temporary', 'undeliverable'] }).notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('email_domain_refusal_created_idx').on(table.createdAt)],
)

export const requestLimit = sqliteTable(
  'request_limit',
  {
    scope: text('scope', {
      enum: [
        'auth_signin',
        'auth_signup',
        'auth_verification',
        'desktop_licence_user',
        'desktop_licence_account',
        'download_link_email',
        'vault_recovery',
      ],
    }).notNull(),
    subjectId: text('subject_id').notNull(),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    windowKey: integer('window_key').notNull().default(0),
    windowStart: integer('window_start').notNull(),
    requestCount: integer('request_count').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.scope, table.subjectId, table.windowKey] }),
    index('request_limit_auth_window_idx')
      .on(table.windowStart)
      .where(sql`${table.scope} IN ('auth_signin', 'auth_signup', 'auth_verification')`),
    index('request_limit_user_idx')
      .on(table.userId)
      .where(sql`${table.userId} IS NOT NULL`),
    check(
      'request_limit_scope_check',
      sql`${table.scope} IN (
      'auth_signin', 'auth_signup', 'auth_verification', 'desktop_licence_user',
      'desktop_licence_account', 'download_link_email', 'vault_recovery'
    )`,
    ),
    check(
      'request_limit_window_key_check',
      sql`${table.windowKey} = CASE
      WHEN ${table.scope} IN ('auth_signin', 'auth_signup', 'auth_verification')
      THEN ${table.windowStart} ELSE 0 END`,
    ),
    check(
      'request_limit_user_check',
      sql`CASE
      WHEN ${table.scope} IN ('download_link_email', 'vault_recovery')
      THEN ${table.userId} IS ${table.subjectId} ELSE ${table.userId} IS NULL END`,
    ),
    check(
      'request_limit_download_count_check',
      sql`${table.scope} <> 'download_link_email' OR ${table.requestCount} BETWEEN 1 AND 3`,
    ),
  ],
)

export const desktopActivityDay = sqliteTable(
  'desktop_activity_day',
  {
    installationId: text('installation_id')
      .notNull()
      .references(() => aiReportingInstallation.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    count: integer('count').notNull(),
    day: integer('day').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.installationId, t.day, t.action] }),
    index('desktop_day_idx').on(t.day, t.action, t.installationId),
  ],
)

export const desktopActivityTotal = sqliteTable(
  'desktop_activity_total',
  {
    installationId: text('installation_id')
      .notNull()
      .references(() => aiReportingInstallation.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    count: integer('count').notNull(),
    firstAt: integer('first_at').notNull(),
    lastAt: integer('last_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.installationId, t.action] })],
)

// Keep historical actor and account references when membership or subscription changes.
export const licenceAdjustment = sqliteTable(
  'licence_adjustment',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    buyerId: text('buyer_id')
      .notNull()
      .references(() => user.id),
    changeQuote: text('change_quote').notNull(),
    totalAmount: integer('total_amount').notNull(),
    status: text('status', { enum: ['pending', 'paid', 'expired', 'review'] }).notNull(),
    linkId: text('link_id').unique(),
    paymentId: text('payment_id').unique(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    paidAt: integer('paid_at'),
  },
  (t) => [
    uniqueIndex('licence_adjustment_open')
      .on(t.accountId)
      .where(sql`${t.status} IN ('pending','review')`),
    index('licence_adjustment_account').on(t.accountId, t.paidAt),
  ],
)

export const cloudCreditPurchase = sqliteTable(
  'cloud_credit_purchase',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    buyerId: text('buyer_id')
      .notNull()
      .references(() => user.id),
    totalAmount: integer('total_amount').notNull(),
    packCredits: integer('pack_credits').notNull(),
    status: text('status', { enum: ['pending', 'paid', 'expired'] }).notNull(),
    linkId: text('link_id').unique(),
    paymentId: text('payment_id').unique(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    paidAt: integer('paid_at'),
  },
  (t) => [
    uniqueIndex('cloud_credit_purchase_pending')
      .on(t.accountId)
      .where(sql`${t.status} = 'pending'`),
    index('cloud_credit_purchase_account').on(t.accountId, t.paidAt),
  ],
)

export const cloudCreditAdjustment = sqliteTable(
  'cloud_credit_adjustment',
  {
    operationId: text('operation_id')
      .notNull()
      .references(() => auditEvent.id),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    sourceId: text('source_id').notNull(),
    requestId: text('request_id'),
    deltaMilli: integer('delta_milli').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.operationId, t.sourceId] }),
    uniqueIndex('cloud_credit_refund').on(t.accountId, t.requestId, t.sourceId),
    index('cloud_adjustment_source').on(t.accountId, t.sourceId),
    foreignKey({
      columns: [t.accountId, t.requestId, t.sourceId],
      foreignColumns: [cloudCreditUse.accountId, cloudCreditUse.requestId, cloudCreditUse.sourceId],
    }),
  ],
)

export const cloudCreditGrant = sqliteTable(
  'cloud_credit_grant',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    kind: text('kind', { enum: ['student', 'topup'] }).notNull(),
    amountMilli: integer('amount_milli').notNull(),
    startsAt: integer('starts_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    revokedAt: integer('revoked_at'),
  },
  (t) => [index('cloud_credit_expiry').on(t.accountId, t.expiresAt)],
)

export const cloudCreditUse = sqliteTable(
  'cloud_credit_use',
  {
    accountId: text('account_id')
      .notNull()
      .references(() => customerAccount.id),
    requestId: text('request_id').notNull(),
    sourceId: text('source_id').notNull(),
    actorId: text('actor_id').notNull(),
    periodStart: integer('period_start').notNull(),
    reservedMilli: integer('reserved_milli').notNull(),
    chargedMilli: integer('charged_milli'),
    createdAt: integer('created_at').notNull(),
    settledAt: integer('settled_at'),
  },
  (t) => [
    primaryKey({ columns: [t.accountId, t.requestId, t.sourceId] }),
    index('cloud_credit_source').on(t.accountId, t.sourceId),
    index('cloud_credit_member').on(t.accountId, t.actorId, t.periodStart),
  ],
)

export const cloudRequest = sqliteTable(
  'cloud_request',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    actorId: text('actor_id').notNull(),
    matterRef: text('matter_ref').notNull(),
    feature: text('feature').notNull(),
    createdMs: integer('created_ms').notNull(),
    status: text('status', { enum: ['reserved', 'complete', 'failed'] }).notNull(),
    submitted: text('submitted').notNull(),
    delivered: text('delivered'),
  },
  (table) => [
    index('cloud_request_account').on(table.accountId),
    index('cloud_request_created').on(table.createdMs, table.id),
    check('cloud_request_status', sql`${table.status} IN ('reserved','complete','failed')`),
  ],
)

export const cloudCall = sqliteTable(
  'cloud_call',
  {
    requestId: text('request_id')
      .notNull()
      .references(() => cloudRequest.id, { onDelete: 'cascade' }),
    ordinal: integer('ordinal').notNull().default(1),
    inputTokens: integer('input_tokens'),
    cachedTokens: integer('cached_tokens'),
    outputTokens: integer('output_tokens'),
    reasoningTokens: integer('reasoning_tokens'),
    estimatedMicroInr: integer('estimated_micro_inr'),
    latencyMs: integer('latency_ms'),
    model: text('model').notNull(),
    sent: text('sent').notNull(),
    received: text('received'),
  },
  (table) => [
    primaryKey({ columns: [table.requestId, table.ordinal] }),
    check('cloud_call_ordinal', sql`${table.ordinal} > 0`),
  ],
)
