import { RGBA, SyntaxStyle, type ScrollBoxRenderable } from "@opentui/core";
import { useKeyboard, useRenderer } from "@opentui/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AgentSession } from "./agent/core";
import type { AgentToolCall, ProviderName } from "./agent/types";
import { builtinTools } from "./tools";
import { getApiKeyEnvName, getDefaultModel } from "./utils/env";

type EntryKind = "system" | "user" | "assistant" | "tool" | "error";

interface TranscriptEntry {
  id: string;
  kind: EntryKind;
  title: string;
  text: string;
}

interface GigabrainAppProps {
  session: AgentSession;
  configuredProviders: ProviderName[];
}

function createEntry(kind: EntryKind, title: string, text: string): TranscriptEntry {
  return {
    id: crypto.randomUUID(),
    kind,
    title,
    text,
  };
}

function formatToolCall(toolCall: AgentToolCall): string {
  return JSON.stringify(toolCall.args, null, 2) === "{}"
    ? toolCall.name
    : `${toolCall.name} ${JSON.stringify(toolCall.args)}`;
}

function summarizeToolResult(result: string, isError: boolean): string {
  const normalized = result.replace(/\s+/g, " ").trim();

  if (normalized.length === 0) {
    return isError ? "tool failed with no error payload" : "tool completed";
  }

  if (normalized.length <= 140) {
    return normalized;
  }

  return `${normalized.slice(0, 137)}...`;
}

function buildWelcomeEntries(session: AgentSession, configuredProviders: ProviderName[]): TranscriptEntry[] {
  const config = session.getConfig();

  return [
    createEntry(
      "system",
      "welcome",
      [
        "Gigabrain is running with OpenTUI.",
        `provider: ${config.provider}`,
        `model: ${config.model}`,
        `configured providers: ${configuredProviders.join(", ") || "none"}`,
        `tools: ${builtinTools.map((tool) => tool.name).join(", ")}`,
        "type a prompt or use :help for commands",
      ].join("\n"),
    ),
  ];
}

function formatHelpText(): string {
  return [
    ":help                  show available commands",
    ":provider <name>       switch provider to openai, gemini, or claude",
    ":provider <name> <model>  switch provider and set model",
    ":model <name>          switch the active model",
    ":reset                 clear conversation history",
    ":status                show current provider and model",
    ":exit                  quit the CLI",
  ].join("\n");
}

function formatStatus(session: AgentSession): string {
  const config = session.getConfig();
  return [
    `provider: ${config.provider}`,
    `model: ${config.model}`,
    `messages in memory: ${session.getMessages().length}`,
  ].join("\n");
}

function normalizeProviderName(value: string): ProviderName | undefined {
  if (value === "openai" || value === "gemini" || value === "claude") {
    return value;
  }

  return undefined;
}

function getEntryColor(kind: EntryKind): string {
  switch (kind) {
    case "system":
      return "#93c5fd";
    case "user":
      return "#f8fafc";
    case "assistant":
      return "#86efac";
    case "tool":
      return "#fcd34d";
    case "error":
      return "#fca5a5";
  }
}

function getPanelTitle(isBusy: boolean): string {
  return isBusy ? "Prompt (assistant thinking...)" : "Prompt";
}

export function GigabrainApp({ session, configuredProviders }: GigabrainAppProps) {
  const renderer = useRenderer();
  const activeAssistantEntryId = useRef<string | null>(null);
  const latestInputValue = useRef("");
  const conversationScrollRef = useRef<ScrollBoxRenderable | null>(null);
  const [config, setConfig] = useState(() => session.getConfig());
  const [inputValue, setInputValue] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>(() =>
    buildWelcomeEntries(session, configuredProviders),
  );
  const markdownSyntaxStyle = useMemo(
    () =>
      SyntaxStyle.fromStyles({
        default: { fg: RGBA.fromHex("#cbd5e1") },
        "markup.heading": { fg: RGBA.fromHex("#e2e8f0"), bold: true },
        "markup.strong": { bold: true },
        "markup.italic": { italic: true },
        "markup.strikethrough": { dim: true },
        "markup.raw": { fg: RGBA.fromHex("#93c5fd") },
        "markup.link": { fg: RGBA.fromHex("#67e8f9") },
        "markup.link.label": { fg: RGBA.fromHex("#67e8f9"), underline: true },
        "markup.link.url": { fg: RGBA.fromHex("#38bdf8"), underline: true },
      }),
    [],
  );

  useEffect(() => () => markdownSyntaxStyle.destroy(), [markdownSyntaxStyle]);

  const syncInputValue = useCallback((value: string) => {
    latestInputValue.current = value;
    setInputValue(value);
  }, []);

  useEffect(() => {
    const scrollbox = conversationScrollRef.current;

    if (!scrollbox) {
      return;
    }

    scrollbox.scrollTo({
      x: 0,
      y: scrollbox.scrollHeight,
    });
  }, [transcript]);

  const appendEntry = useCallback((kind: EntryKind, title: string, text: string): string => {
    const entry = createEntry(kind, title, text);
    setTranscript((current) => [...current, entry]);
    return entry.id;
  }, []);

  const appendToAssistantEntry = useCallback((chunk: string) => {
    let entryId = activeAssistantEntryId.current;

    if (!entryId) {
      entryId = createEntry("assistant", "assistant", "").id;
      activeAssistantEntryId.current = entryId;
      setTranscript((current) => [...current, { id: entryId!, kind: "assistant", title: "assistant", text: "" }]);
    }

    setTranscript((current) =>
      current.map((entry) =>
        entry.id === entryId
          ? {
              ...entry,
              text: `${entry.text}${chunk}`,
            }
          : entry,
      ),
    );
  }, []);

  const resetTranscript = useCallback(
    (message?: string) => {
      const entries = buildWelcomeEntries(session, configuredProviders);
      if (message) {
        entries.push(createEntry("system", "session", message));
      }
      activeAssistantEntryId.current = null;
      setTranscript(entries);
      setConfig(session.getConfig());
    },
    [configuredProviders, session],
  );

  const handleCommand = useCallback(
    async (rawInput: string): Promise<void> => {
      const [command, ...rest] = rawInput.slice(1).trim().split(/\s+/);

      switch (command) {
        case "help":
          appendEntry("system", "help", formatHelpText());
          return;
        case "exit":
        case "quit":
          await renderer.destroy();
          return;
        case "reset":
          session.reset();
          resetTranscript("conversation reset");
          return;
        case "status":
          appendEntry("system", "status", formatStatus(session));
          return;
        case "provider": {
          const nextProvider = normalizeProviderName(rest[0] ?? "");

          if (!nextProvider) {
            appendEntry("error", "error", "usage: :provider <openai|gemini|claude> [model]");
            return;
          }

          if (!configuredProviders.includes(nextProvider)) {
            appendEntry(
              "error",
              "error",
              `provider ${nextProvider} is not configured. Set ${getApiKeyEnvName(nextProvider)} first.`,
            );
            return;
          }

          const nextModel = rest[1] ?? getDefaultModel(nextProvider);

          try {
            session.setProvider(nextProvider, nextModel);
            setConfig(session.getConfig());
            appendEntry("system", "status", `provider switched to ${nextProvider} (${nextModel})`);
          } catch (error) {
            appendEntry("error", "error", error instanceof Error ? error.message : "failed to switch provider");
          }
          return;
        }
        case "model": {
          const nextModel = rest.join(" ").trim();

          if (!nextModel) {
            appendEntry("error", "error", "usage: :model <model-name>");
            return;
          }

          session.setModel(nextModel);
          setConfig(session.getConfig());
          appendEntry("system", "status", `model switched to ${nextModel}`);
          return;
        }
        default:
          appendEntry("error", "error", `unknown command: ${rawInput}`);
      }
    },
    [appendEntry, configuredProviders, renderer, resetTranscript, session],
  );

  const submitInput = useCallback(async (rawInput?: string): Promise<void> => {
    const trimmedInput = (rawInput ?? latestInputValue.current).trim();

    if (!trimmedInput || isBusy) {
      return;
    }

    latestInputValue.current = "";
    setInputValue("");
    appendEntry("user", "you", trimmedInput);

    if (trimmedInput.startsWith(":")) {
      await handleCommand(trimmedInput);
      return;
    }

    setIsBusy(true);
    activeAssistantEntryId.current = null;

    try {
      await session.run(trimmedInput, {
        onTextDelta(text) {
          appendToAssistantEntry(text);
        },
        onToolCall(toolCall) {
          activeAssistantEntryId.current = null;
          appendEntry("tool", "tool", formatToolCall(toolCall));
        },
        onToolResult(toolCall, result, isError) {
          appendEntry(
            isError ? "error" : "tool",
            isError ? "tool error" : `${toolCall.name} result`,
            summarizeToolResult(result, isError),
          );
        },
      });
      setConfig(session.getConfig());
    } catch (error) {
      appendEntry("error", "error", error instanceof Error ? error.message : "unknown agent error");
    } finally {
      activeAssistantEntryId.current = null;
      setIsBusy(false);
    }
  }, [appendEntry, appendToAssistantEntry, handleCommand, isBusy, session]);

  useKeyboard((key) => {
    if (key.repeated) {
      return;
    }

    if (key.name === "escape" && inputValue.length > 0) {
      latestInputValue.current = "";
      setInputValue("");
    }
  });

  return (
    <box width="100%" height="100%" flexDirection="column" backgroundColor="#020617">
      <box
        flexDirection="row"
        justifyContent="space-between"
        alignItems="center"
        paddingX={1}
        paddingY={1}
        border
        borderColor="#1e293b"
        title="Gigabrain"
      >
        <text>
          <strong>provider</strong>: {config.provider}  <strong>model</strong>: {config.model}
        </text>
        <text fg="#94a3b8">Enter send | Drag select + Cmd+C copy | Ctrl+C quit</text>
      </box>

      <box flexDirection="row" flexGrow={1} width="100%">
        <box flexGrow={1} padding={1}>
          <box border borderColor="#1e293b" title="Conversation" width="100%" height="100%">
            <scrollbox ref={conversationScrollRef} width="100%" height="100%" stickyScroll stickyStart="bottom">
              <box flexDirection="column" width="100%" padding={1}>
                {transcript.map((entry) => (
                  <box key={entry.id} flexDirection="column" width="100%" paddingBottom={1}>
                    <text fg={getEntryColor(entry.kind)}>
                      <strong>{entry.title}</strong>
                    </text>
                    {entry.kind === "assistant" ? (
                      <markdown
                        content={entry.text}
                        syntaxStyle={markdownSyntaxStyle}
                        streaming={entry.id === activeAssistantEntryId.current}
                        conceal
                        width="100%"
                      />
                    ) : (
                      <text fg={entry.kind === "user" ? "#e2e8f0" : "#cbd5e1"}>{entry.text}</text>
                    )}
                  </box>
                ))}
              </box>
            </scrollbox>
          </box>
        </box>

        <box width={34} paddingTop={1} paddingRight={1} paddingBottom={1}>
          <box
            width="100%"
            height="100%"
            flexDirection="column"
            gap={1}
            border
            borderColor="#1e293b"
            title="Sidebar"
            padding={1}
          >
            <box flexDirection="column" gap={1}>
              <text fg="#93c5fd">
                <strong>Status</strong>
              </text>
              <text>configured: {configuredProviders.join(", ") || "none"}</text>
              <text>tools: {builtinTools.map((tool) => tool.name).join(", ")}</text>
              <text>messages: {session.getMessages().length}</text>
              <text>{isBusy ? "assistant is responding..." : "ready"}</text>
            </box>

            <box flexDirection="column" gap={1}>
              <text fg="#fcd34d">
                <strong>Commands</strong>
              </text>
              <text>:help</text>
              <text>:provider &lt;name&gt; [model]</text>
              <text>:model &lt;name&gt;</text>
              <text>:reset</text>
              <text>:status</text>
              <text>:exit</text>
            </box>
          </box>
        </box>
      </box>

      <box paddingX={1} paddingBottom={1}>
        <box
          width="100%"
          border
          borderColor="#1e293b"
          title={getPanelTitle(isBusy)}
          padding={1}
          flexDirection="column"
          gap={1}
        >
          <input
            value={inputValue}
            onInput={syncInputValue}
            onChange={syncInputValue}
            onSubmit={() => {
              void submitInput();
            }}
            placeholder={isBusy ? "Wait for the current response to finish..." : "Type a prompt or command..."}
            focused
            width="100%"
            backgroundColor="#0f172a"
            focusedBackgroundColor="#111827"
            textColor="#f8fafc"
            cursorColor="#38bdf8"
            placeholderColor="#64748b"
          />
          <text fg="#64748b">
            {isBusy
              ? "streaming response..."
              : "single-line input for now; drag to select transcript text, then use Cmd+C to copy"}
          </text>
        </box>
      </box>
    </box>
  );
}
