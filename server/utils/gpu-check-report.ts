import { applicationFailure } from './application-error.ts'

export const gpuCheckOutcomes = [
  'ok',
  'loader_missing',
  'zero_adapters',
  'software_only',
  'timeout',
  'crashed',
  'invalid_reply',
] as const

const reasons = [
  'catalog_unpublished',
  'insufficient_vram',
  'integrated_slower',
  'ram_below_floor',
  'probe_failed',
  'selected',
] as const
const runtimeCodes = {
  vulkan_worker_launch_failed: ['launch'],
  vulkan_device_lost: ['load', 'inference'],
  vulkan_timeout: ['launch', 'load', 'inference'],
  metal_working_set_refused: ['load', 'inference'],
} as const
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const sha = /^[0-9a-f]{64}$/
const version = /^[0-9]{1,5}(?:\.[0-9]{1,5}){2}(?:-(?:unsigned|beta|rc)\.[0-9]{1,8})?$/
const builds = {
  windows: /^(?:[0-9]{1,6}\.){0,3}[0-9]{1,6}$/,
  macos: /^[0-9]{1,3}[A-Z][0-9]{1,6}[a-z]?$/,
  linux: /^[0-9]{1,5}(?:\.[0-9]{1,5}){1,3}$/,
}
const cpuModels =
  /^(?:Apple M[1-9][0-9]?(?: Pro| Max| Ultra)?|Intel (?:Core i[3579]-[0-9]{4,5}[A-Z]{0,3}|Core (?:Ultra )?[3579] [0-9]{3}[A-Z]{0,3}|Xeon (?:Gold |Silver |Platinum |Bronze |[EW]-)?[0-9]{3,5}[A-Z]{0,3}|(?:Processor|Celeron|Pentium|Atom) [A-Z]?[0-9]{3,5}[A-Z]{0,3})|AMD (?:Ryzen [3579] (?:PRO )?[0-9]{4}[A-Z0-9]{0,5}|Ryzen AI (?:Max\+? |[3579] )?(?:HX )?[0-9]{3}|Ryzen Threadripper (?:PRO )?[0-9]{4}[A-Z]{0,3}|EPYC [0-9]{4}[A-Z0-9]{0,3}))$/
const gpuModels =
  /^(?:NVIDIA (?:(?:GeForce (?:RTX|GTX|GT) |RTX (?:PRO )?|Quadro )[A-Z]?[0-9]{3,4})(?: Ti)?(?: SUPER)?(?: Laptop GPU)?|AMD Radeon (?:Graphics|Vega [0-9]{1,2} Graphics|(?:RX |PRO W)?[0-9]{3,4}[MS]?(?: XT| XTX| GRE)?(?: Graphics)?)|Intel (?:Arc(?: [AB]?[0-9]{3}[MV]?(?: Graphics| GPU)?| Graphics)|Iris Xe Graphics|(?:UHD|HD) Graphics(?: [0-9]{3})?)|Microsoft Basic Render Driver|Software Vulkan)$/

function shape(value: unknown, fields: string[]) {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).length !== fields.length ||
    fields.some((field) => !Object.hasOwn(value, field))
  )
    applicationFailure(422)
  return value as Record<string, unknown>
}

function choose<T extends string>(value: unknown, values: readonly T[]): T {
  if (!values.some((allowed) => allowed === value)) applicationFailure(422)
  return value as T
}

function text(value: unknown, pattern: RegExp) {
  if (
    typeof value !== 'string' ||
    value.length > 80 ||
    !pattern.test(value) ||
    /[\r\n]/.test(value)
  )
    applicationFailure(422)
  return value
}

function integer(value: unknown, max: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > max)
    applicationFailure(422)
  return value
}

function nullable<T>(value: unknown, parse: (value: unknown) => T) {
  return value === null ? null : parse(value)
}

function boolean(value: unknown) {
  if (typeof value !== 'boolean') applicationFailure(422)
  return value
}

const cap32 = (value: unknown) => integer(value, 0xffff_ffff)
const cores = (value: unknown) => integer(value, 4096)
const memory = (value: unknown) => integer(value, 2 ** 50)
const elapsed = (value: unknown) => integer(value, 600_000)

function adapterData(value: unknown) {
  const adapter = shape(value, [
    'index',
    'name',
    'vendorId',
    'deviceId',
    'kind',
    'driverVersion',
    'apiVersion',
    'totalBytes',
    'availableBytes',
  ])
  const totalBytes = nullable(adapter.totalBytes, memory)
  const availableBytes = nullable(adapter.availableBytes, memory)
  if (totalBytes !== null && availableBytes !== null && availableBytes > totalBytes)
    applicationFailure(422)
  return {
    index: integer(adapter.index, 255),
    name: nullable(adapter.name, (name) => text(name, gpuModels)),
    vendorId: nullable(adapter.vendorId, cap32),
    deviceId: nullable(adapter.deviceId, cap32),
    kind: choose(adapter.kind, ['discrete', 'integrated', 'other']),
    driverVersion: nullable(adapter.driverVersion, cap32),
    apiVersion: nullable(adapter.apiVersion, cap32),
    totalBytes,
    availableBytes,
  }
}

function runtimeData(value: unknown) {
  const runtime = shape(value, ['jobId', 'stage', 'code'])
  const code = choose(runtime.code, Object.keys(runtimeCodes) as (keyof typeof runtimeCodes)[])
  const stages: readonly ('launch' | 'load' | 'inference')[] = runtimeCodes[code]
  return {
    jobId: text(runtime.jobId, uuid),
    stage: choose(runtime.stage, stages),
    code,
  }
}

function integratedData(value: unknown) {
  const check = shape(value, ['adapterIndex', 'faster', 'cpuElapsedMs', 'gpuElapsedMs'])
  const faster = nullable(check.faster, boolean)
  const gpuElapsedMs = nullable(check.gpuElapsedMs, elapsed)
  if ((faster === null) !== (gpuElapsedMs === null)) applicationFailure(422)
  return {
    adapterIndex: integer(check.adapterIndex, 255),
    faster,
    cpuElapsedMs: elapsed(check.cpuElapsedMs),
    gpuElapsedMs,
  }
}

export function gpuCheckEvent(record: unknown, currentHour: number, earliestHour: number) {
  const event = shape(record, ['id', 'kind', 'hour', 'schema_version', 'gpu_check'])
  const hour = integer(event.hour, currentHour + 1)
  if (event.schema_version !== 1 || hour < earliestHour) applicationFailure(422)
  const data = shape(event.gpu_check, [
    'appVersion',
    'os',
    'osBuild',
    'cpuModel',
    'physicalCores',
    'performanceCores',
    'logicalCores',
    'installedRamBytes',
    'cpuWorker',
    'vulkanWorkerSha256',
    'loaderPresent',
    'outcome',
    'probeMs',
    'workerExitCode',
    'adapters',
    'selectedBackend',
    'reason',
    'runtimeFailure',
    'integratedCheck',
  ])
  const os = choose(data.os, ['windows', 'macos', 'linux'])
  if (!Array.isArray(data.adapters) || data.adapters.length > 16) applicationFailure(422)
  const adapters = data.adapters.map(adapterData)
  if (new Set(adapters.map(({ index }) => index)).size !== adapters.length) applicationFailure(422)
  const report = {
    appVersion: text(data.appVersion, version),
    os,
    osBuild: nullable(data.osBuild, (build) => text(build, builds[os])),
    cpuModel: nullable(data.cpuModel, (model) => text(model, cpuModels)),
    physicalCores: nullable(data.physicalCores, cores),
    performanceCores: nullable(data.performanceCores, cores),
    logicalCores: nullable(data.logicalCores, cores),
    installedRamBytes: nullable(data.installedRamBytes, memory),
    cpuWorker: nullable(data.cpuWorker, (worker) => choose(worker, ['baseline', 'avx2', 'avx512'])),
    vulkanWorkerSha256: nullable(data.vulkanWorkerSha256, (pin) => text(pin, sha)),
    loaderPresent: nullable(data.loaderPresent, boolean),
    outcome: nullable(data.outcome, (outcome) => choose(outcome, gpuCheckOutcomes)),
    probeMs: nullable(data.probeMs, (probeMs) => integer(probeMs, 15_000)),
    workerExitCode: nullable(data.workerExitCode, cap32),
    adapters,
    selectedBackend: choose(data.selectedBackend, ['cpu', 'metal', 'vulkan']),
    reason: choose(data.reason, reasons),
    runtimeFailure: nullable(data.runtimeFailure, runtimeData),
    integratedCheck: nullable(data.integratedCheck, integratedData),
  }
  if (
    (!report.outcome && !report.runtimeFailure && !report.integratedCheck) ||
    (report.outcome === null) !== (report.probeMs === null) ||
    (report.outcome && os === 'windows' && !report.vulkanWorkerSha256) ||
    (os !== 'windows' &&
      (report.vulkanWorkerSha256 !== null ||
        report.loaderPresent !== null ||
        report.workerExitCode !== null ||
        adapters.length !== 0 ||
        report.integratedCheck !== null ||
        report.selectedBackend === 'vulkan' ||
        report.outcome === 'loader_missing' ||
        report.outcome === 'software_only')) ||
    (os !== 'macos' && report.selectedBackend === 'metal') ||
    (os === 'linux' && report.outcome !== null) ||
    (os === 'windows' &&
      ((report.outcome === 'ok' && !adapters.some(({ kind }) => kind !== 'other')) ||
        (report.outcome === 'software_only' &&
          (!adapters.length || adapters.some(({ kind }) => kind !== 'other'))) ||
        (report.outcome !== null &&
          !['ok', 'software_only'].includes(report.outcome) &&
          adapters.length !== 0))) ||
    (report.integratedCheck &&
      !adapters.some(
        ({ index, kind }) =>
          index === report.integratedCheck?.adapterIndex && kind === 'integrated',
      )) ||
    (report.runtimeFailure &&
      (report.runtimeFailure.code === 'metal_working_set_refused'
        ? os !== 'macos'
        : os !== 'windows')) ||
    Buffer.byteLength(JSON.stringify(report)) > 6500
  )
    applicationFailure(422)
  return { gpuCheck: true as const, id: text(event.id, uuid), hour, report }
}

export type GpuCheckReport = ReturnType<typeof gpuCheckEvent>['report']
