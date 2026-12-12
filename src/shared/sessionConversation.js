'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { resolveSessionFile } = require('./sessionFiles');
const { antigravityDataRoots } = require('./providers/antigravity/selfSync');
const { antigravityCliDataDir } = require('./clientSources');
const { expandHomePath } = require('./t3/sessionMetadata');
const { isCompressedCodexTranscript, readCompressedCodexTranscript } = require('./providers/codex/transcript');
const { conversationQuery, MAX_CONVERSATION_BYTES, MAX_MESSAGE_TEXT } = require('./sessionConversationProtocol');

const MAX_FILE_BYTES = 64 * 1024 * 1024;
const MAX_CONFIG_BYTES = 256 * 1024;
const MAX_MEDIA_ATTACHMENTS = 64;
const CODEX_INJECTED_PREFIXES = [
  '# AGENTS.md instructions',
  '<environment_context>',
  '<user_instructions>',
  '<turn_aborted>'
];
const CODEX_VSCODE_CONTEXT_PREFIX = '# Context from my IDE setup:';
const CODEX_REQUEST_MARKER = 'my request for codex';

function textContent(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (['input_image', 'image', 'image_url'].includes(value.type)) return '[图片附件]';
    if (typeof value.text === 'string') return value.text;
    return '';
  }
  if (!Array.isArray(value)) return '';
  return value.map((part) => {
    if (typeof part === 'string') return part;
    if (!part || typeof part !== 'object') return '';
    if (['input_image', 'image', 'image_url'].includes(part.type)) return '[图片附件]';
    if (typeof part.text === 'string') return part.text;
    return '';
  }).filter(Boolean).join('\n');
}

function printable(value) {
  return typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value, null, 2);
}

function printableOutput(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  if (Array.isArray(value)) {
    const extracted = textContent(value);
    if (extracted) return extracted;
    if (value.some((part) => part && typeof part === 'object'
      && (typeof part.text === 'string' || ['input_image', 'image', 'image_url'].includes(part.type)))) {
      return '';
    }
    return printable(value);
  }
  if (typeof value === 'object' && Array.isArray(value.content)) {
    const extracted = printableOutput(value.content);
    if (extracted) return extracted;
  }
  return printable(value);
}

function mediaPlaceholders(row) {
  if (!Array.isArray(row?.media)) return [];
  const placeholders = [];
  for (const item of row.media) {
    if (placeholders.length >= MAX_MEDIA_ATTACHMENTS) break;
    if (!item || typeof item !== 'object') continue;
    const mediaType = [item.mime_type, item.mimeType, item.media_type, item.mediaType]
      .find((candidate) => typeof candidate === 'string' && candidate.trim()) || 'image/png';
    if (!mediaType.trim().startsWith('image/')) continue;
    const hasPayload = [item.data, item.inline_data, item.uri, item.path]
      .some((candidate) => typeof candidate === 'string' && candidate.length > 0);
    if (hasPayload) placeholders.push('[图片附件]');
  }
  return placeholders;
}

function isCodexWrappedInTag(text) {
  if (!text.startsWith('<')) return false;
  const match = /^<([A-Za-z0-9_-]+)(?:\s[^>]*)?>/.exec(text);
  if (!match) return false;
  return text.endsWith(`</${match[1]}>`);
}

function isCodexImageWrapper(text) {
  return text === '</image>' || (text.startsWith('<image ') && text.endsWith('>') && !text.includes('\n'));
}

function codexRequestHeadingPayload(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith('#')) return null;
  const heading = trimmed.replace(/^#+/, '').trimStart();
  if (!heading.toLowerCase().startsWith(CODEX_REQUEST_MARKER)) return null;
  const suffix = heading.slice(CODEX_REQUEST_MARKER.length).trimStart();
  if (!suffix) return '';
  if (![':', '：', '-', '—'].includes(suffix[0])) return null;
  return suffix.replace(/^[\s:：\-—]+/, '').trim();
}

function extractCodexIdePrompt(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let prompt = null;
  let headingIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const inlinePrompt = codexRequestHeadingPayload(lines[i]);
    if (inlinePrompt === null) continue;
    if (inlinePrompt) {
      prompt = inlinePrompt;
      headingIndex = i;
      continue;
    }
    const following = lines.slice(i + 1).join('\n').trim();
    prompt = following || null;
    headingIndex = prompt ? i : -1;
  }
  if (!prompt || headingIndex < 0) return { context: text, prompt: '' };
  return { context: lines.slice(0, headingIndex).join('\n').trim(), prompt };
}

function splitCodexUserContent(rawContent) {
  const injectedParts = [];
  const userParts = [];
  const handleText = (text, hasImage) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (hasImage && isCodexImageWrapper(trimmed)) return;
    if (CODEX_INJECTED_PREFIXES.some((prefix) => trimmed.startsWith(prefix)) || isCodexWrappedInTag(trimmed)) {
      injectedParts.push(text);
    } else if (trimmed.startsWith(CODEX_VSCODE_CONTEXT_PREFIX)) {
      const extracted = extractCodexIdePrompt(trimmed);
      if (extracted.context) injectedParts.push(extracted.context);
      if (extracted.prompt) userParts.push(extracted.prompt);
    } else {
      userParts.push(text);
    }
  };
  if (typeof rawContent === 'string') {
    handleText(rawContent, false);
  } else if (Array.isArray(rawContent)) {
    const hasImage = rawContent.some((part) => part && typeof part === 'object'
      && ['input_image', 'image', 'image_url'].includes(part.type));
    for (const part of rawContent) {
      if (typeof part === 'string') handleText(part, hasImage);
      else if (!part || typeof part !== 'object') continue;
      else if (['input_image', 'image', 'image_url'].includes(part.type)) userParts.push('[图片附件]');
      else if (typeof part.text === 'string') handleText(part.text, hasImage);
    }
  } else if (rawContent && typeof rawContent === 'object') {
    if (['input_image', 'image', 'image_url'].includes(rawContent.type)) userParts.push('[图片附件]');
    else if (typeof rawContent.text === 'string') handleText(rawContent.text, false);
  }
  return { injectedParts, userText: userParts.join('\n') };
}

function parseCodexConversation(records) {
  const messages = [];
  const last = new Map();
  const seenCallIds = new Set();
  let turnId = '';
  let lastCompactionIndex = -1;
  let lastGoal = null;

  function recordCallIds(payload) {
    if (typeof payload.call_id === 'string' && payload.call_id) seenCallIds.add(payload.call_id);
    if (typeof payload.id === 'string' && payload.id) seenCallIds.add(payload.id);
  }

  function push(record, role, text, kind, origin) {
    if (!text.trim()) return -1;
    if (role === 'assistant') last.delete('user');
    const previous = last.get(role);
    // Native UI events and model-history items can describe the same message.
    // Deduplicate only across those two representations, within the same turn.
    const sameText = previous && previous.text.replace(/\n?\[图片附件\]/g, '') === text.replace(/\n?\[图片附件\]/g, '');
    if (previous && previous.turnId === turnId && sameText && previous.origin !== origin
      && ['event', 'message'].includes(origin) && ['event', 'message'].includes(previous.origin)) {
      if (origin === 'message') messages[previous.index].text = text;
      previous.origin = 'message';
      return previous.index;
    }
    const message = { id: String(messages.length), role, text, kind,
      timestamp: typeof record.timestamp === 'string' ? record.timestamp.slice(0, 40) : '' };
    messages.push(message);
    last.set(role, { text, turnId, origin, index: messages.length - 1 });
    lastCompactionIndex = -1;
    return messages.length - 1;
  }

  function pushCompaction(record, summary) {
    const clean = summary.trim();
    if (lastCompactionIndex >= 0) {
      if (clean && messages[lastCompactionIndex].text === '上下文已压缩') {
        messages[lastCompactionIndex].text = summary;
      }
      return;
    }
    const idx = push(record, 'system', clean ? summary : '上下文已压缩', 'compaction', 'context');
    if (idx >= 0) lastCompactionIndex = idx;
  }

  for (const record of records) {
    const payload = record.payload || {};
    if (record.type === 'turn_context' || (record.type === 'event_msg' && payload.type === 'task_started')) {
      if (payload.turn_id && payload.turn_id !== turnId) { turnId = payload.turn_id; last.clear(); }
    }
    if (record.type === 'response_item') {
      if (payload.type === 'message') {
        if (payload.role === 'user') {
          const { injectedParts, userText } = splitCodexUserContent(payload.content);
          for (const part of injectedParts) push(record, 'system', part, 'context', 'context');
          if (userText) push(record, 'user', userText, 'message', 'message');
        } else {
          const role = payload.role === 'assistant' ? 'assistant' : 'system';
          push(record, role, textContent(payload.content), role === 'system' ? 'context' : 'message', 'message');
        }
      } else if (['function_call', 'custom_tool_call', 'local_shell_call'].includes(payload.type)) {
        recordCallIds(payload);
        const defaultName = payload.type === 'local_shell_call' ? 'local_shell' : 'tool_call';
        push(record, 'tool', printable(payload.arguments ?? payload.input ?? payload.action), String(payload.name || defaultName).slice(0, 80), 'tool');
      } else if (['function_call_output', 'custom_tool_call_output'].includes(payload.type)) {
        recordCallIds(payload);
        push(record, 'tool', printableOutput(payload.output), 'tool_result', 'tool');
      } else if (payload.type === 'web_search_call') {
        recordCallIds(payload);
        push(record, 'tool', printable(payload.action) || 'web_search', 'web_search', 'tool');
      } else if (payload.type === 'agent_message') {
        const body = textContent(payload.content);
        const author = typeof payload.author === 'string' ? payload.author.trim() : '';
        push(record, 'system', author && body.trim() ? `[${author}]\n${body}` : body, 'subagent', 'event');
      } else if (payload.type === 'compaction') {
        pushCompaction(record, '');
      } else if (payload.type === 'reasoning') {
        // Only persisted readable summaries/content; encrypted reasoning is never decoded.
        const readable = [textContent(payload.summary), textContent(payload.content)].filter((part) => part.trim()).join('\n\n');
        push(record, 'assistant', readable, 'reasoning_summary', 'summary');
      }
    } else if (record.type === 'event_msg') {
      if (['task_complete', 'turn_aborted'].includes(payload.type)) last.clear();
      if (payload.type === 'turn_aborted' && payload.reason != null) {
        const reason = typeof payload.reason === 'string' ? payload.reason : printable(payload.reason);
        if (reason.trim()) push(record, 'system', reason, 'aborted', 'event');
      } else if (payload.type === 'thread_goal_updated' && payload.goal && typeof payload.goal === 'object') {
        const objective = typeof payload.goal.objective === 'string' ? payload.goal.objective : '';
        if (objective.trim()) {
          const status = typeof payload.goal.status === 'string' ? payload.goal.status.trim() : '';
          if (!lastGoal || lastGoal.objective !== objective || lastGoal.status !== status) {
            lastGoal = { objective, status };
            push(record, 'system', status ? `[${status}]\n${objective}` : objective, 'goal', 'event');
          }
        }
      } else if (['user_message', 'agent_message'].includes(payload.type)) {
        const rawText = textContent(payload.message ?? payload.text);
        if (payload.type === 'user_message' && rawText.trim().startsWith(CODEX_VSCODE_CONTEXT_PREFIX)) {
          const extracted = extractCodexIdePrompt(rawText.trim());
          if (extracted.prompt) push(record, 'user', extracted.prompt, 'message', 'event');
        } else {
          push(record, payload.type === 'user_message' ? 'user' : 'assistant', rawText, 'message', 'event');
        }
      } else if (payload.type === 'item_completed' && payload.item && typeof payload.item === 'object') {
        const item = payload.item;
        const itemType = typeof item.type === 'string' ? item.type : '';
        const itemId = typeof item.id === 'string' ? item.id : '';
        if (['AgentMessage', 'agentMessage', 'agent_message', 'UserMessage', 'userMessage', 'user_message'].includes(itemType)) {
          const isUser = itemType.toLowerCase().startsWith('user');
          const rawText = textContent(item.text ?? item.content);
          if (isUser && rawText.trim().startsWith(CODEX_VSCODE_CONTEXT_PREFIX)) {
            const extracted = extractCodexIdePrompt(rawText.trim());
            if (extracted.prompt) push(record, 'user', extracted.prompt, 'message', 'event');
          } else {
            push(record, isUser ? 'user' : 'assistant', rawText, 'message', 'event');
          }
        } else if (['ContextCompaction', 'contextCompaction', 'context_compaction'].includes(itemType)) {
          pushCompaction(record, '');
        } else if (itemId && seenCallIds.has(itemId)) {
          // Codex 0.119+ writes call -> output -> item_completed with the same id; avoid duplicating it.
        } else if (['CommandExecution', 'commandExecution', 'command_execution'].includes(itemType)) {
          push(record, 'tool', [printable(item.command), printableOutput(item.aggregatedOutput ?? item.aggregated_output)].filter(Boolean).join('\n'), 'command', 'tool');
        } else if (['FileChange', 'fileChange', 'file_change'].includes(itemType)) {
          push(record, 'tool', printable(item.changes), 'file_change', 'tool');
        } else if (['McpToolCall', 'mcpToolCall', 'mcp_tool_call'].includes(itemType)) {
          const toolName = item.server && item.tool ? `${item.server}/${item.tool}` : (item.tool || 'mcp_tool');
          const output = item.result != null ? printableOutput(item.result) : printableOutput(item.error);
          push(record, 'tool', [printable(item.arguments), output].filter(Boolean).join('\n'), String(toolName).slice(0, 80), 'tool');
        } else if (['WebSearch', 'webSearch', 'web_search'].includes(itemType)
          || (itemType === 'Extension' && typeof item.kind === 'string' && item.kind.startsWith('web.'))) {
          push(record, 'tool', printable(item.action ?? item.query) || 'web_search', 'web_search', 'tool');
        } else if (['ImageView', 'imageView', 'image_view'].includes(itemType)) {
          if (typeof item.path === 'string' && item.path.trim()) push(record, 'tool', '[图片附件]', 'image_view', 'tool');
        }
      }
    } else if (record.type === 'compacted') {
      pushCompaction(record, textContent(payload.message));
    }
  }
  return messages;
}

function unwrapT3CodePrompt(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('<t3_code_instructions>')) return null;
  const closeInst = trimmed.indexOf('</t3_code_instructions>');
  if (closeInst < 0) return null;
  const instructions = trimmed.slice(0, closeInst + '</t3_code_instructions>'.length).trim();
  const afterInst = trimmed.slice(closeInst + '</t3_code_instructions>'.length);
  const match = /^\s*<user_request>([\s\S]*?)<\/user_request>\s*$/.exec(afterInst);
  if (!match) return null;
  return {
    request: match[1].replace(/^\r?\n/, '').replace(/\r?\n$/, ''),
    context: instructions
  };
}

function antigravityUserInput(content) {
  const match = /^\s*<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>([\s\S]*)$/.exec(content);
  if (!match) return unwrapT3CodePrompt(content);
  const inner = match[1].replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  let remaining = match[2].trim();
  if (!remaining) {
    // Preserve bare <USER_REQUEST>literal</USER_REQUEST>, unless it carries T3 Code's ACP envelope.
    return unwrapT3CodePrompt(inner);
  }
  // Recognize the export envelope, not arbitrary XML in a user's message.
  // Unknown/partial suffixes retain the original text instead of losing data.
  while (remaining) {
    const opening = /^<(ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>/.exec(remaining);
    if (!opening) return null;
    const closing = `</${opening[1]}>`;
    const end = remaining.indexOf(closing, opening[0].length);
    if (end < 0) return null;
    remaining = remaining.slice(end + closing.length).trimStart();
  }
  const outerContext = match[2].trim();
  const t3 = unwrapT3CodePrompt(inner);
  if (t3) {
    return {
      request: t3.request,
      context: [t3.context, outerContext].filter(Boolean).join('\n')
    };
  }
  return {
    request: inner,
    context: outerContext
  };
}

function sanitizeSubagentLabel(raw) {
  return String(raw || '').trim().replace(/[\s:]/g, '-').slice(0, 40);
}

function defaultSubagentLabel(sender) {
  const prefix = String(sender || '').trim().replace(/[\s:]/g, '').slice(0, 8);
  return prefix ? `subagent-${prefix}` : 'subagent';
}

function extractSubagentConversationId(content) {
  if (typeof content !== 'string' || !content.includes('Created the following subagent:')) return '';
  const match = /"conversationId"\s*:\s*"([^"]+)"/.exec(content);
  return match ? match[1] : '';
}

function stripSystemMessageWrapper(raw) {
  let s = String(raw || '').trim();
  if (s.startsWith('The following is a <SYSTEM_MESSAGE>')) {
    const newline = s.indexOf('\n');
    if (newline >= 0) s = s.slice(newline + 1).trim();
  }
  if (s.startsWith('<SYSTEM_MESSAGE')) {
    const closeOpen = s.indexOf('>');
    if (closeOpen >= 0) {
      let body = s.slice(closeOpen + 1);
      if (body.endsWith('</SYSTEM_MESSAGE>')) body = body.slice(0, -'</SYSTEM_MESSAGE>'.length);
      s = body.trim();
    }
  }
  return s;
}

function parseMessageEnvelope(inner) {
  if (!inner.startsWith('[Message]')) return null;
  const rest = inner.slice('[Message]'.length).trimStart();
  const senderIdx = rest.indexOf('sender=');
  if (senderIdx < 0) return null;
  const afterSender = rest.slice(senderIdx + 'sender='.length);
  const wsMatch = /\s/.exec(afterSender);
  const end = wsMatch ? wsMatch.index : afterSender.length;
  const sender = afterSender.slice(0, end).trim();
  const afterSenderRest = afterSender.slice(end);
  const contentIdx = afterSenderRest.indexOf('content=');
  if (contentIdx < 0) return null;
  const body = afterSenderRest.slice(contentIdx + 'content='.length).trim();
  return { sender, body };
}

function isTypedToolResult(row, rawName) {
  const kind = typeof row.type === 'string' ? row.type : '';
  if (!kind) return false;
  if (kind === 'GENERIC') return true;
  if (kind === 'ERROR_MESSAGE' && (row.source == null || row.source === 'SYSTEM')) return true;
  if (row.source !== 'MODEL' || kind === 'PLANNER_RESPONSE') return false;
  if (['replace_file_content', 'edit_file', 'multi_replace_file_content', 'write_to_file', 'write_file'].includes(rawName)) {
    return kind === 'CODE_ACTION';
  }
  if (rawName === 'list_dir') return kind === 'LIST_DIRECTORY';
  if (rawName === 'run_command' || rawName === 'run_shell_command') {
    return kind === 'RUN_COMMAND' || kind === 'RUN_SHELL_COMMAND';
  }
  return kind.toLowerCase() === String(rawName || '').toLowerCase();
}

function parseAntigravityConversation(records) {
  const steps = new Map();
  for (const row of records) if (Number.isSafeInteger(row.step_index) && row.step_index >= 0) steps.set(row.step_index, row);
  const messages = [];
  const pendingCalls = [];
  const subagentLabels = new Map();

  for (const [index, row] of [...steps].sort(([a], [b]) => a - b)) {
    const timestamp = typeof row.created_at === 'string' ? row.created_at.slice(0, 40) : '';
    const add = (text, kind, messageRole) => {
      if (text.trim()) messages.push({ id: `${index}.${messages.length}`, role: messageRole, text, timestamp, kind });
    };

    if (row.type === 'USER_INPUT') {
      pendingCalls.length = 0;
      const content = textContent(row.content);
      const media = mediaPlaceholders(row);
      const userInput = antigravityUserInput(content);
      if (userInput) {
        const userText = [userInput.request, ...media].filter((part) => part.trim()).join('\n');
        add(userText, 'message', 'user');
        add(userInput.context, 'context', 'system');
      } else {
        const userText = [content, ...media].filter((part) => part.trim()).join('\n');
        add(userText, 'message', 'user');
      }
      continue;
    }

    if (row.type === 'GENERIC' || row.source === 'TOOL'
      || (pendingCalls.length > 0 && isTypedToolResult(row, pendingCalls[0].rawName))) {
      const pending = pendingCalls.length > 0 ? pendingCalls.shift() : null;
      const content = textContent(row.content);
      const error = typeof row.error === 'string' ? row.error : '';
      const media = mediaPlaceholders(row);
      if (pending && pending.subagentType !== undefined) {
        const convId = extractSubagentConversationId(content);
        if (convId) subagentLabels.set(convId, pending.subagentType || defaultSubagentLabel(convId));
      }
      const body = content.trim() ? content : error.trim() ? error : '';
      const combined = [body, ...media].filter((part) => part.trim()).join('\n');
      add(combined, 'tool_result', 'tool');
      continue;
    }

    if (row.type === 'PLANNER_RESPONSE' || row.source === 'MODEL') {
      pendingCalls.length = 0;
      add(textContent(row.content), 'message', 'assistant');
      add(textContent(row.thinking), 'reasoning_summary', 'assistant');
      if (Array.isArray(row.tool_calls)) {
        for (const call of row.tool_calls) {
          if (!call || typeof call !== 'object') continue;
          const name = String(call.name || call.function?.name || 'tool_call').slice(0, 80);
          const rawArgs = call.args ?? call.arguments ?? call.input ?? call.function?.arguments;
          let subagentType;
          if (name === 'invoke_subagent' && rawArgs && typeof rawArgs === 'object') {
            subagentType = sanitizeSubagentLabel(rawArgs.TypeName || rawArgs.type_name || '');
            const convId = rawArgs.ConversationId || rawArgs.conversation_id;
            if (typeof convId === 'string' && convId && subagentType) {
              subagentLabels.set(convId, subagentType);
            }
          }
          pendingCalls.push({ rawName: name, subagentType });
          add(printable(rawArgs) || name, name, 'tool');
        }
      }
      continue;
    }

    if (row.type === 'SYSTEM_MESSAGE') {
      const inner = stripSystemMessageWrapper(textContent(row.content));
      if (row.source === 'SYSTEM_SDK') {
        add(inner, 'context', 'system');
      } else {
        const envelope = parseMessageEnvelope(inner);
        if (envelope) {
          const { sender, body } = envelope;
          if (sender && sender !== 'system' && !sender.includes('/task-')) {
            const label = subagentLabels.get(sender) || defaultSubagentLabel(sender);
            add(body ? `[${label}]\n${body}` : `[${label}]`, 'subagent', 'system');
          } else {
            add(body, 'context', 'system');
          }
        } else {
          add(inner, 'context', 'system');
        }
      }
      continue;
    }

    if (row.type === 'CHECKPOINT') {
      add(textContent(row.content), 'compaction', 'system');
      continue;
    }

    if (row.type === 'ERROR_MESSAGE') {
      const err = (typeof row.error === 'string' && row.error.trim()) ? row.error : textContent(row.content);
      add(err, 'error', 'system');
      continue;
    }

    add(textContent(row.content), String(row.type || 'event').slice(0, 80), 'system');
  }
  return messages;
}

function stripWin32VerbatimPrefix(filePath, platform = process.platform) {
  if (platform !== 'win32' || typeof filePath !== 'string') return filePath;
  if (/^\\\\\?\\UNC\\/i.test(filePath)) return `\\\\${filePath.slice(8)}`;
  if (/^\\\\\?\\[A-Za-z]:[\\/]/.test(filePath)) return filePath.slice(4);
  return filePath;
}

function inside(root, file, platform = process.platform) {
  const realRoot = stripWin32VerbatimPrefix(fs.realpathSync(stripWin32VerbatimPrefix(root, platform)), platform);
  const realFile = stripWin32VerbatimPrefix(fs.realpathSync(stripWin32VerbatimPrefix(file, platform)), platform);
  const relative = path.relative(realRoot, realFile);
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function sortedSubdirs(dir, limit = 256) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
      .slice(0, limit)
      .map((name) => path.join(dir, name));
  } catch (_) {
    return [];
  }
}

function orcaSlotRoots(home, env, platform = process.platform) {
  const appData = platform === 'darwin'
    ? path.join(home, 'Library', 'Application Support')
    : platform === 'win32'
      ? ((typeof env.APPDATA === 'string' && env.APPDATA.trim()) ? env.APPDATA.trim() : path.join(home, 'AppData', 'Roaming'))
      : ((typeof env.XDG_CONFIG_HOME === 'string' && path.isAbsolute(env.XDG_CONFIG_HOME)) ? env.XDG_CONFIG_HOME : path.join(home, '.config'));
  const parents = [
    path.join(appData, 'orca', 'agy-sessions'),
    path.join(home, '.gemini', 'sessions')
  ];
  const slots = [];
  for (const parent of parents) {
    for (const subdir of sortedSubdirs(parent)) {
      if (/^[0-9a-f]{32}$/i.test(path.basename(subdir))) slots.push(subdir);
    }
  }
  return slots;
}

function t3AntigravityAcpRoots(home, env) {
  const homes = [];
  const seenCanonical = new Set();
  const configured = typeof env.T3CODE_HOME === 'string' ? env.T3CODE_HOME.trim() : '';
  const candidates = [
    ...(configured ? [path.resolve(expandHomePath(configured, home))] : []),
    path.join(home, '.t3')
  ];
  for (const candidate of candidates) {
    if (homes.includes(candidate)) continue;
    try {
      const canonical = fs.realpathSync(candidate);
      if (seenCanonical.has(canonical)) continue;
      seenCanonical.add(canonical);
    } catch (_) {}
    homes.push(candidate);
  }
  const roots = [];
  for (const t3Home of homes) {
    for (const stateDir of ['userdata', 'dev', path.join('dev', 'userdata')]) {
      const instancesRoot = path.join(t3Home, stateDir, 'providers', 'antigravity');
      for (const instanceDir of sortedSubdirs(instancesRoot)) {
        roots.push(path.join(instanceDir, 'antigravity-acp'));
      }
    }
  }
  return roots;
}

function antigravityRoots(home, env, platform = process.platform) {
  const explicitHome = typeof env.ANTIGRAVITY_HOME === 'string' ? env.ANTIGRAVITY_HOME.trim() : '';
  const explicitData = typeof env.ANTIGRAVITY_DATA_DIR === 'string' ? env.ANTIGRAVITY_DATA_DIR.trim() : '';
  const geminiHome = (typeof env.GEMINI_CLI_HOME === 'string' && env.GEMINI_CLI_HOME.trim())
    ? env.GEMINI_CLI_HOME.trim()
    : path.join(home, '.gemini');
  const roots = [
    explicitHome,
    explicitData,
    // Orca moves a resumed conversation into its per-chat slot and continues it there,
    // while an older copy can stay behind in ~/.gemini/antigravity*, so slots take precedence.
    ...orcaSlotRoots(home, env, platform),
    path.dirname(antigravityCliDataDir({ homeDir: home, env })),
    ...antigravityDataRoots(home),
    path.join(geminiHome, 'antigravity-acp'),
    path.join(home, '.gemini', 'antigravity-acp')
  ].filter(Boolean);
  // CC Switch launches API-key profiles in their own --gemini_dir.
  for (const profileDir of sortedSubdirs(path.join(home, '.cc-switch', 'agy'))) {
    roots.push(path.join(profileDir, 'antigravity-cli'));
  }
  // T3 Code launches antigravity-acp with an isolated GEMINI_HOME per instance.
  roots.push(...t3AntigravityAcpRoots(home, env));
  return [...new Set(roots)];
}

function codexSqliteHomeOverride(root, home, env) {
  try {
    const configPath = path.join(root, 'config.toml');
    const stat = fs.statSync(configPath);
    if (stat.isFile() && stat.size <= MAX_CONFIG_BYTES) {
      const text = fs.readFileSync(configPath, 'utf8');
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        if (trimmed.startsWith('[')) break;
        const match = /^sqlite_home\s*=\s*(?:"([^"]+)"|'([^']+)')/.exec(trimmed);
        const raw = (match?.[1] || match?.[2] || '').trim();
        if (raw) return path.resolve(expandHomePath(raw, home));
      }
    }
  } catch (_) {}
  const fromEnv = typeof env.CODEX_SQLITE_HOME === 'string' ? env.CODEX_SQLITE_HOME.trim() : '';
  return fromEnv ? path.resolve(expandHomePath(fromEnv, home)) : '';
}

function versionedCodexStateDbs(dir) {
  try {
    return fs.readdirSync(dir)
      .map((name) => {
        const match = /^state_(\d+)\.sqlite$/.exec(name);
        return match ? { filePath: path.join(dir, name), version: Number(match[1]) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.version - a.version)
      .map((entry) => entry.filePath);
  } catch (_) {
    return [];
  }
}

function isWindowsWslUncPath(filePath, platform = process.platform) {
  return platform === 'win32' && /^\\\\(?:wsl\$|wsl\.localhost)\\/i.test(String(filePath || ''));
}

function sourceFile(client, sessionId, home, env, platform = process.platform) {
  if (client === 'antigravity') {
    for (const root of antigravityRoots(home, env, platform)) {
      const file = path.join(root, 'brain', sessionId, '.system_generated', 'logs', 'transcript_full.jsonl');
      try { if (fs.statSync(file).isFile() && inside(root, file, platform)) return file; } catch (_) {}
    }
    return '';
  }
  const root = stripWin32VerbatimPrefix((typeof env.CODEX_HOME === 'string' && env.CODEX_HOME.trim())
    ? env.CODEX_HOME.trim()
    : path.join(home, '.codex'), platform);
  const file = resolveSessionFile('codex', sessionId, home, { env });
  if (file && inside(root, file, platform)) return file;
  // Dots/native thread identities can be bare UUIDs rather than rollout names.
  if (!/^[a-f0-9-]{36}$/i.test(sessionId)) return '';
  const { discoverDbPaths } = require('./providers/codex/sessionMetadata');
  const { resolveSqlite, openDb } = require('./sqliteReadOnly');
  const sqlite = resolveSqlite({});
  if (!sqlite) return '';
  const extraSqliteHome = codexSqliteHomeOverride(root, home, env);
  const dbPaths = [...new Set([
    ...(extraSqliteHome ? versionedCodexStateDbs(extraSqliteHome) : []),
    ...discoverDbPaths({ homeDir: home, env })
  ])];
  for (const dbPath of dbPaths) {
    // Windows cannot lock SQLite databases over the WSL 9P redirector.
    if (isWindowsWslUncPath(dbPath, platform)) continue;
    let db;
    try {
      db = openDb(dbPath, sqlite);
      const row = db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(sessionId);
      if (!row?.rollout_path) continue;
      const rawRollout = stripWin32VerbatimPrefix(row.rollout_path, platform);
      const candidate = path.isAbsolute(rawRollout) ? rawRollout : path.join(root, rawRollout);
      if (inside(root, candidate, platform)) return candidate;
    } catch (_) {} finally { db?.close(); }
  }
  return '';
}

function readBytes(file) {
  if (isCompressedCodexTranscript(file)) return readCompressedCodexTranscript(file);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error('file_too_large');
    const bytes = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      const read = fs.readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (!read) break;
      offset += read;
    }
    return bytes.subarray(0, offset);
  } finally { fs.closeSync(fd); }
}

function pageOf(messages, revision, cursor, incomplete) {
  if (cursor && cursor.split(':')[0] !== revision) return { error: 'source_changed' };
  const offset = cursor ? Number(cursor.split(':')[1]) : 0;
  const page = [];
  let index = 0;
  let bytes = 1024;
  for (const message of messages) {
    for (let start = 0, part = 0; start < message.text.length; part++) {
      let end = Math.min(message.text.length, start + MAX_MESSAGE_TEXT);
      // Keep Unicode surrogate pairs together across page boundaries.
      if (end < message.text.length && /[\uD800-\uDBFF]/.test(message.text[end - 1])) end--;
      const item = { ...message, id: `${message.id}.${part}`, text: message.text.slice(start, end), continued: part > 0 };
      start = end;
      if (index++ < offset) continue;
      const size = Buffer.byteLength(JSON.stringify(item)) + 1;
      if (page.length >= 40 || bytes + size > MAX_CONVERSATION_BYTES - 1024) {
        return { messages: page, revision, nextCursor: `${revision}:${index - 1}`, incomplete };
      }
      bytes += size;
      page.push(item);
    }
  }
  if (offset > index) return { error: 'invalid_request' };
  return { messages: page, revision, nextCursor: '', incomplete };
}

function readSessionConversation(query, { home = os.homedir(), env = process.env, platform = process.platform } = {}) {
  let input;
  try { input = conversationQuery(query); } catch (_) { return { error: 'invalid_request' }; }
  const split = input.key.indexOf(':');
  const client = input.key.slice(0, split);
  const sessionId = input.key.slice(split + 1);
  try {
    const file = sourceFile(client, sessionId, home, env, platform);
    if (!file) return { error: 'source_unavailable' };
    const bytes = readBytes(file);
    const hash = createHash('sha256');
    // Separating user input, structured tool results and goal events changes fragment
    // offsets even when the file is unchanged. Old cursors must request a fresh first page.
    if (client === 'antigravity') hash.update('antigravity-v2\0');
    else if (client === 'codex') hash.update('codex-v2\0');
    const revision = hash.update(bytes).digest('hex').slice(0, 24);
    const lines = bytes.toString('utf8').split(/\r?\n/);
    const records = [];
    let incomplete = false;
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const record = JSON.parse(line);
        if (record && typeof record === 'object' && !Array.isArray(record)) records.push(record);
        else incomplete = true;
      } catch (_) { incomplete = true; }
    }
    if (client === 'codex') {
      const header = records[0];
      if (header?.type !== 'session_meta' || !header.payload?.id
        || (/^[a-f0-9-]{36}$/i.test(sessionId) && header.payload.id !== sessionId)) return { error: 'source_unavailable' };
    }
    return pageOf(client === 'codex' ? parseCodexConversation(records) : parseAntigravityConversation(records), revision, input.cursor, incomplete);
  } catch (error) {
    return { error: error.message === 'file_too_large' ? 'file_too_large' : 'read_failed' };
  }
}

module.exports = { readSessionConversation, parseCodexConversation, parseAntigravityConversation };
