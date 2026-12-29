// Only for the local dev portal. The original shared Q8 releases use the
// macOS legacy variant on every platform. Desktop still selects the backend.
const trialReleases = [
  '1b04acba824817554f4ce23639bc8495ff70453b8fcb047900c731521021f2c1', // Lite
  '10cc391b403021dd11c614679d2fd92f611c3681d29e29651b717316965d61e1', // Core
  '809626574d0cb43d4becfa56169980da2bb448f2299270f7be443cb89d0a6ae4', // Plus
  '6b0a101b0a86697fe11eabcc1a7db72699a9f3d4b18b6a1ac75ea3fb2c26c450', // Pro
  '0a34067a40f25d3149b36885faa62bee0e5284d0f9edc102acfc00e115d953e8', // Search
]

export async function seedTrialModelDownloads(client) {
  const actor = 'local-trial-search-fixture'
  await client.batch(
    [
      {
        sql: 'INSERT INTO user (id, name, email) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING',
        args: [actor, 'Local trial model fixture', 'local-trial-model@example.test'],
      },
      {
        // NULL means the trial has no policy yet. Never undo an explicit pause.
        sql: `INSERT INTO ai_model
          (id, name, mode, revision, downloads_enabled, downloads_updated_at, downloads_updated_by_user_id)
          SELECT DISTINCT v.model_id, '', '', 0, 1, ?, ?
          FROM ai_catalog_variant v JOIN ai_model r ON r.sha256 = v.sha256 AND r.model_id = v.model_id
          WHERE v.sha256 IN (${trialReleases.map(() => '?').join(', ')})
            AND v.platform = 'macos-arm64' AND v.legacy = 1
            AND v.channel = 'stable' AND v.state = 'published'
            AND r.record_type = 'release' AND r.revoked = 0
          ON CONFLICT(id) DO UPDATE SET downloads_enabled = excluded.downloads_enabled,
            downloads_updated_at = excluded.downloads_updated_at,
            downloads_updated_by_user_id = excluded.downloads_updated_by_user_id
          WHERE ai_model.downloads_enabled IS NULL`,
        args: [Date.now(), actor, ...trialReleases],
      },
    ],
    'write',
  )
}
