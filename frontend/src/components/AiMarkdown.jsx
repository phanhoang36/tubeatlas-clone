import ReactMarkdown from 'react-markdown';

/**
 * Clean Dark Mode Markdown renderer for Gemini AI analysis output.
 */
export default function AiMarkdown({ content }) {
  if (!content) return null;

  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-200">
      <ReactMarkdown
        components={{
          h1: ({ children }) => (
            <h1 className="mt-4 mb-2 border-b border-slate-800 pb-1.5 text-base font-bold text-white first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-5 mb-2 flex items-center gap-2 border-b border-indigo-500/20 pb-1.5 text-[15px] font-bold text-indigo-300 first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-3.5 mb-1.5 text-sm font-semibold text-fuchsia-300">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="mt-3 mb-1 text-sm font-semibold text-slate-100">{children}</h4>
          ),
          p: ({ children }) => <p className="leading-relaxed text-slate-200">{children}</p>,
          ul: ({ children }) => (
            <ul className="my-2 list-disc space-y-1.5 pl-5 text-slate-200 marker:text-indigo-400">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="my-2 list-decimal space-y-1.5 pl-5 text-slate-200 marker:font-semibold marker:text-indigo-400">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          strong: ({ children }) => (
            <strong className="font-semibold text-white">{children}</strong>
          ),
          em: ({ children }) => <em className="italic text-slate-300">{children}</em>,
          blockquote: ({ children }) => (
            <blockquote className="my-2.5 rounded-r-xl border-l-2 border-indigo-500 bg-indigo-500/10 py-2 pr-3 pl-3.5 text-slate-200">
              {children}
            </blockquote>
          ),
          code: ({ children, className }) => {
            const isBlock = Boolean(className);
            return isBlock ? (
              <code className="block overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-indigo-200">
                {children}
              </code>
            ) : (
              <code className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-xs text-amber-200">
                {children}
              </code>
            );
          },
          hr: () => <hr className="my-4 border-slate-800" />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
