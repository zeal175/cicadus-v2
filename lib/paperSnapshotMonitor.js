/**
 * Structured logs for paper snapshot / knowledge-base generation.
 * Grep or filter: paperSnapshotMonitor
 */

export function logPaperSnapshot(event, payload = {}) {
  const line = {
    tag: 'paperSnapshotMonitor',
    event,
    ts: new Date().toISOString(),
    ...payload,
  }
  try {
    console.log('[paperSnapshotMonitor]', JSON.stringify(line))
  } catch {
    console.log('[paperSnapshotMonitor]', event, payload)
  }
}
