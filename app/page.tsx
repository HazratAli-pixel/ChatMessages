"use client";
import { motion } from "framer-motion";
import _ from "lodash";
import { Loader2, MessageSquare, Send, Settings, Trash2 } from "lucide-react";
import { marked } from "marked";
import { useEffect, useRef, useState } from "react";

const renderer = {
  paragraph({ text }: { text: string }) {
    return `<p class="text-white leading-relaxed">${text}</p>`;
  },
  heading({ text, depth }: { text: string; depth: number }) {
    const size = depth === 1 ? "text-2xl" : depth === 2 ? "text-xl" : "text-lg";
    return `<h${depth} class="text-white font-semibold mt-3 mb-1 ${size}">${text}</h${depth}>`;
  },
  list({ body, ordered }: { body: string; ordered: boolean }) {
    const tag = ordered ? "ol" : "ul";
    const className = ordered ? "list-decimal ml-6" : "list-disc ml-6";
    return `<${tag} class="${className} text-white">${body}</${tag}>`;
  },
  listitem({ text }: { text: string }) {
    return `<li class="my-1">${text}</li>`;
  },
  code({ text, lang }: { text: string; lang?: string }) {
    const safe = _.escape(String(text || "")).trim();
    const language = lang ? lang : "plaintext";
    const id = `code-${Math.random().toString(36).slice(2, 9)}`;

    return `
      <div class="relative group my-2">
        <pre id="${id}" class="bg-gray-900 p-3 rounded-lg overflow-x-auto">
          <code class="text-sm text-green-400 language-${language}">${safe}</code>
        </pre>
        <button
          onclick="const btn=this; navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(()=>{btn.innerText='Copied!';setTimeout(()=>btn.innerText='Copy',1200);});"
          class="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-all text-xs bg-gray-700 text-white px-2 py-1 rounded-md border border-gray-600 hover:bg-gray-600"
        >
          Copy
        </button>
      </div>
    `;
  },
  blockquote({ text }: { text: string }) {
    return `<blockquote class="border-l-4 border-blue-600 pl-4 italic text-gray-300 my-2">${text}</blockquote>`;
  },
  link({ href, title, text }: { href: string; title?: string; text: string }) {
    const t = title ? ` title="${_.escape(title)}"` : "";
    return `<a href="${href}"${t} target="_blank" rel="noopener noreferrer" class="text-blue-400 hover:underline">${text}</a>`;
  },
  image({ href, text, title }: { href: string; text: string; title?: string }) {
    const t = title ? ` title="${_.escape(title)}"` : "";
    return `<img src="${href}" alt="${_.escape(
      text
    )}"${t} class="max-w-full h-auto rounded-md my-2" />`;
  },
  table({ header, rows }: { header: string; rows: string[] }) {
    // header is already a <tr> row string in marked's table pipeline
    return `
      <div class="overflow-x-auto my-3">
        <table class="table-auto w-full border-collapse border border-gray-700">
          <thead class="bg-gray-800 text-white">${header}</thead>
          <tbody>${rows.join("")}</tbody>
        </table>
      </div>
    `;
  },
  tablerow({ cells }: { cells: string[] }) {
    return `<tr class="border-b border-gray-700">${cells.join("")}</tr>`;
  },
  tablecell({ text, header }: { text: string; header?: boolean }) {
    const Tag = header ? "th" : "td";
    const classes = header
      ? "px-4 py-2 font-semibold text-white"
      : "px-4 py-2 text-white";
    return `<${Tag} class="${classes}">${text}</${Tag}>`;
  },
};

marked.setOptions({ gfm: true });
// @ts-expect-error , not need to type fully
marked.use({ renderer });

// --- Types (simple) ---
type Role = "user" | "assistant";
type Message = { role: Role; content: string };

// --- Component ---
export default function OpenAIChatApp() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [model, setModel] = useState("gpt-5"); // default (you can change)
  const [temperature, setTemperature] = useState(0);
  const [error, setError] = useState("");
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // load saved API key
  useEffect(() => {
    // console.log("openApiKey", openAiKey);
    const openAiKey = process.env.NEXT_PUBLIC_OPEN_AI_KEY!;
    if (openAiKey) setApiKey(openAiKey);
  }, []);

  // send message & stream response
  const sendMessage = async () => {
    if (!input.trim()) {
      setError("Please type a message.");
      return;
    }
    if (!apiKey) {
      setError("Add your OpenAI API key in Settings.");
      return;
    }

    setError("");
    const userMessage: Message = { role: "user", content: input };
    // append user message
    setMessages((prev) => [...prev, userMessage]);

    // prepare assistant message placeholder
    const assistantPlaceholder: Message = { role: "assistant", content: "" };
    setMessages((prev) => [...prev, assistantPlaceholder]);

    setInput("");
    setIsLoading(true);

    try {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [...messages, userMessage], // send history + current user message
          ...(model !== "gpt-5" && { temperature }),
          stream: true,
        }),
      });

      if (!res.ok) {
        // try parse JSON error
        const errJson = await res.json().catch(() => null);
        const msg = errJson?.error?.message || `HTTP ${res.status}`;
        throw new Error(msg);
      }

      if (!res.body) throw new Error("No response body from OpenAI (stream).");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let done = false;

      // We'll update the last assistant message in-place
      while (!done) {
        const { value, done: d } = await reader.read();
        done = !!d;
        if (value) {
          const chunk = decoder.decode(value, { stream: !done });
          // The stream might contain multiple lines like: data: {...}\n\n
          const lines = chunk
            .split("\n")
            .map((l) => l.trim())
            .filter(Boolean);

          for (const line of lines) {
            // openai stream lines start with "data: "
            if (line.startsWith("data:")) {
              const jsonStr = line.replace(/^data:\s*/, "");
              if (jsonStr === "[DONE]") {
                // stream finished marker
                continue;
              }
              try {
                const parsed = JSON.parse(jsonStr);
                const delta = parsed.choices?.[0]?.delta;
                const content = delta?.content || "";
                if (content) {
                  // update last assistant message
                  setMessages((prev) => {
                    // find last assistant message index
                    const idx = prev
                      .map((m) => m.role)
                      .lastIndexOf("assistant");
                    if (idx === -1) return prev;
                    const copy = [...prev];
                    const existing = copy[idx]?.content ?? "";
                    copy[idx] = { ...copy[idx], content: existing + content };
                    return copy;
                  });
                }
              } catch (e) {
                // Sometimes parser fails if the chunk contains partial JSON — ignore
                // It's okay; next chunk will complete it.
                // But be careful not to crash.
                // console.debug("stream-json-parse-failed", e);
              }
            } else {
              // Some servers may send plain JSON w/o prefix — try parse
              try {
                const parsed = JSON.parse(line);
                const content = parsed.choices?.[0]?.delta?.content || "";
                if (content) {
                  setMessages((prev) => {
                    const idx = prev
                      .map((m) => m.role)
                      .lastIndexOf("assistant");
                    if (idx === -1) return prev;
                    const copy = [...prev];
                    const existing = copy[idx]?.content ?? "";
                    copy[idx] = { ...copy[idx], content: existing + content };
                    return copy;
                  });
                }
              } catch {
                // ignore
              }
            }
          }
        }
      }
    } catch (err: unknown) {
      if (typeof err === "object" && err !== null && "message" in err) {
        setError(
          (err as { message?: string }).message ||
            "Unknown error while streaming response."
        );
      } else {
        setError("Unknown error while streaming response.");
      }
      // remove the last assistant placeholder if it has no content
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?.role === "assistant" && !last.content) {
          return prev.slice(0, -1);
        }
        return prev;
      });
    } finally {
      setIsLoading(false);
    }
  };

  const clearChat = () => {
    setMessages([]);
    setError("");
  };

  // Helper: render markdown output safely
  const renderMarkdown = (text: string) => {
    try {
      return marked.parse(String(text || ""));
    } catch {
      return _.escape(String(text || ""));
    }
  };

  return (
    <div className="flex flex-col h-screen bg-gray-900 text-white">
      {/* Header */}
      <header className="bg-gray-800 border-b border-gray-700 p-4 flex justify-between items-center">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-6 h-6 text-blue-400" />
          <h1 className="text-xl font-bold">OpenAI Chat</h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={clearChat}
            className="p-2 hover:bg-gray-700 rounded-lg transition-colors"
            title="Clear chat"
          >
            <Trash2 className="w-5 h-5" />
          </button>
          <button
            onClick={() => setShowSettings((s) => !s)}
            className="p-2 hover:bg-gray-700 rounded-lg transition-colors"
            title="Settings"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Settings Panel */}
      {showSettings && (
        <div className="bg-gray-800 border-b border-gray-700 p-4 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2">Model</label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value="gpt-5">gpt-5</option>
                <option value="gpt-4o-mini">gpt-4o-mini</option>
                <option value="gpt-4">gpt-4</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">
                Temperature: {temperature}
              </label>
              <input
                type="range"
                min="0"
                max="2"
                step="0.1"
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
                className="w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <div className="text-center space-y-4">
              <MessageSquare className="w-16 h-16 text-gray-600 mx-auto" />
              <h2 className="text-2xl font-bold text-gray-400">
                Start a conversation
              </h2>
              <p className="text-gray-500">
                {apiKey
                  ? "Type a message below to get started"
                  : "Add your OpenAI API key in settings"}
              </p>
            </div>
          </div>
        )}

        {messages.map((msg, idx) => {
          const isUser = msg.role === "user";
          return (
            <div
              key={idx}
              className={`flex ${isUser ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-3xl px-4 py-3 rounded-lg ${
                  isUser
                    ? "bg-blue-600 text-white"
                    : "bg-gray-800 text-gray-100"
                }`}
              >
                <div className="text-xs font-semibold mb-1 opacity-70">
                  {isUser ? "You" : "Assistant"}
                </div>

                {/* Animated assistant message: fade + slide */}
                {!isUser ? (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    // markdown rendered HTML
                    className="prose prose-invert max-w-none"
                    dangerouslySetInnerHTML={{
                      __html: renderMarkdown(msg.content),
                    }}
                  />
                ) : (
                  <div className="whitespace-pre-wrap">{msg.content}</div>
                )}
              </div>
            </div>
          );
        })}

        {isLoading && (
          <div className="flex justify-start">
            <motion.div
              className="bg-gray-800 px-4 py-3 rounded-lg flex items-center gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25 }}
            >
              <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              <motion.span
                animate={{ opacity: [0.4, 1, 0.4] }}
                transition={{ repeat: Infinity, duration: 1.2 }}
                className="text-gray-400"
              >
                Thinking...
              </motion.span>
            </motion.div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Error */}
      {error && (
        <div className="px-4 py-2 bg-red-900/50 border-t border-red-800 text-red-200">
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* Input */}
      <div className="border-t border-gray-700 p-4 bg-gray-800">
        <div className="max-w-4xl mx-auto flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!isLoading) sendMessage();
              }
            }}
            placeholder={
              apiKey ? "Type your message..." : "Add API key in settings first"
            }
            disabled={!apiKey || isLoading}
            className="flex-1 px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed"
          />
          <button
            onClick={sendMessage}
            disabled={!apiKey || isLoading || !input.trim()}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-700 disabled:cursor-not-allowed rounded-lg transition-colors flex items-center gap-2"
            title="Send"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
