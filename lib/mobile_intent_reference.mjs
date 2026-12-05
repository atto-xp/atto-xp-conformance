/* Host REFERENCE oracle only. Does not authenticate actor identities or
 * prove Swift/Kotlin/C guest execution. No platform native APIs here. */
export function assessMobileIntent(intent, host) {
  const fields = ['app','scene','owner','generation','expectedRevision',
                  'encodedBytes','operations'];
  if (!intent || Object.getPrototypeOf(intent) !== Object.prototype ||
      Object.keys(intent).length !== fields.length ||
      fields.some(k => !Object.hasOwn(intent,k) ||
        !Number.isSafeInteger(intent[k]) || intent[k] < 0) ||
      !host || Object.getPrototypeOf(host) !== Object.prototype)
    return 'INVALID';
  // The host snapshot is trusted only after validating its explicit data shape.
  // In particular, truthy strings, numbers and accessor properties are not flags.
  const hostFlags = ['onUIThread','alive','foreground','osPermission',
                     'entitlement','actorGrant'];
  if (hostFlags.some(k => {
    const d = Object.getOwnPropertyDescriptor(host,k);
    return !d || typeof d.value !== 'boolean';
  })) return 'INVALID';
  if (!(intent.app && intent.scene && intent.owner && intent.generation))
    return 'INVALID';
  if (!host.onUIThread) return 'WRONG_THREAD';
  if (intent.app !== host.app || intent.scene !== host.scene ||
      intent.owner !== host.owner || intent.generation !== host.generation)
    return 'STALE_OWNER';
  if (!host.alive || !host.foreground) return 'INACTIVE';
  if (!host.osPermission || !host.entitlement || !host.actorGrant)
    return 'PERMISSION_DENIED';
  if (!intent.encodedBytes || intent.encodedBytes > 65536 ||
      !intent.operations || intent.operations > 256)
    return 'QUOTA';
  if (intent.expectedRevision !== host.revision ||
      !Number.isSafeInteger(host.revision) || host.revision < 0)
    return 'STALE_REVISION';
  return 'ADMISSIBLE'; // UI-thread preflight, NOT proof of mutation
}
