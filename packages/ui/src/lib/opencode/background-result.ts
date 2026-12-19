// external: https://github.com/anomalyco/opencode/blob/v2.4.1/packages/core/src/session/background-result.ts Since 2.4.0 every background report is one <background-result kind="..."> block; history from 2.3 keeps <subagent> and <shell> blocks.
const ENVELOPE = /^\s*<(background-result|subagent|shell)\b([^>]*)>\r?\n?([\s\S]*?)\r?\n?<\/\1>\s*$/i
const ENVELOPE_WITH_RAW_ATTRIBUTES = /^\s*<(background-result)\b(\s[^>]*?\b(?:command|description)="[\s\S]*?")>\r?\n([\s\S]*?)\r?\n?<\/\1>\s*$/i
const KIND = /\bkind="([^"]*)"/
const SESSION_ID = /\b(?:sessionID|childID|id)="([^"]+)"/
const SHELL_ID = /\b(?:shellID|id)="([^"]+)"/
const JOB_ID = /\b(?:jobID|id)="([^"]+)"/
const AGENT = /\bagent="([^"]+)"/
const STATE = /\bstate="([^"]+)"/

export type BackgroundResultKind = "subagent" | "shell" | "codemode"

type SubagentEnvelopeState = "running" | "completed" | "error" | "cancelled"
type JobEnvelopeState = "completed" | "error" | "cancelled"

export type BackgroundResultEnvelope =
  | {
    kind: "subagent"
    childSessionID: string
    state: SubagentEnvelopeState
    agent?: string
    description?: string
    body: string
  }
  | {
    kind: "shell"
    shellID: string
    state: JobEnvelopeState
    command?: string
    body: string
  }
  | {
    kind: "codemode"
    jobID: string
    state: JobEnvelopeState
    body: string
  }

function isJobEnvelopeState(value: string | undefined): value is JobEnvelopeState {
  return value === "completed" || value === "error" || value === "cancelled"
}

function isSubagentEnvelopeState(value: string | undefined): value is SubagentEnvelopeState {
  return value === "running" || isJobEnvelopeState(value)
}

function readTrailingOrQuotedAttribute(attributes: string, name: "description" | "command"): string | undefined {
  const inline = new RegExp(`\\b${name}="([^"]*)"(?=\\s+[a-zA-Z]+="|\\s*$)`).exec(attributes)?.[1]
  if (inline !== undefined) return inline || undefined
  const trailing = new RegExp(`\\b${name}="([\\s\\S]*)"\\s*$`).exec(attributes)?.[1]
  return trailing || undefined
}

export function readBackgroundResultEnvelope(text: string): BackgroundResultEnvelope | undefined {
  const match = text.match(ENVELOPE_WITH_RAW_ATTRIBUTES) ?? text.match(ENVELOPE)
  if (!match) return undefined
  const [, tag, attributes, body] = match
  if (tag.toLowerCase() !== "background-result") return undefined
  const kind = attributes.match(KIND)?.[1]
  const rawState = attributes.match(STATE)?.[1]
  if (kind === "subagent") {
    const childSessionID = attributes.match(SESSION_ID)?.[1]?.trim()
    if (!childSessionID || !isSubagentEnvelopeState(rawState)) return undefined
    const agent = attributes.match(AGENT)?.[1]?.trim() || undefined
    const description = readTrailingOrQuotedAttribute(attributes, "description")
    const result: Extract<BackgroundResultEnvelope, { kind: "subagent" }> = {
      kind,
      childSessionID,
      state: rawState,
      body,
    }
    if (agent) result.agent = agent
    if (description) result.description = description
    return result
  }
  if (kind === "shell") {
    const shellID = attributes.match(SHELL_ID)?.[1]?.trim()
    if (!shellID || !isJobEnvelopeState(rawState)) return undefined
    const command = readTrailingOrQuotedAttribute(attributes, "command")
    const result: Extract<BackgroundResultEnvelope, { kind: "shell" }> = {
      kind,
      shellID,
      state: rawState,
      body,
    }
    if (command) result.command = command
    return result
  }
  if (kind === "codemode") {
    const jobID = attributes.match(JOB_ID)?.[1]?.trim()
    if (!jobID || !isJobEnvelopeState(rawState)) return undefined
    return { kind, jobID, state: rawState, body }
  }
  return undefined
}

export function unwrapBackgroundResult(text: string, kind: BackgroundResultKind): string | undefined {
  const match = text.match(ENVELOPE_WITH_RAW_ATTRIBUTES) ?? text.match(ENVELOPE)
  if (!match) return undefined
  const [, tag, attributes, body] = match
  const name = tag.toLowerCase()
  const reported = name === "background-result" ? attributes.match(KIND)?.[1] : name
  return reported === kind ? body : undefined
}
