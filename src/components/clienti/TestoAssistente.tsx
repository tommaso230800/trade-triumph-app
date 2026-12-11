import ReactMarkdown, { type Components } from "react-markdown";

/**
 * Testo dell'assistente della chat: grassetto, elenchi e a capo, niente altro.
 * Link, immagini e HTML non passano (ReactMarkdown non esegue HTML e qui si
 * lasciano solo gli elementi sotto). Spaziature a multipli di 4px.
 */
const COMPONENTI: Components = {
  p: ({ children }) => <p className="whitespace-pre-line [&:not(:first-child)]:mt-2">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  ul: ({ children }) => <ul className="list-disc space-y-1 pl-4 [&:not(:first-child)]:mt-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1 pl-4 [&:not(:first-child)]:mt-1">{children}</ol>,
  li: ({ children }) => <li className="pl-1 [&>p]:mt-0">{children}</li>,
  h1: ({ children }) => <p className="font-semibold [&:not(:first-child)]:mt-2">{children}</p>,
  h2: ({ children }) => <p className="font-semibold [&:not(:first-child)]:mt-2">{children}</p>,
  h3: ({ children }) => <p className="font-semibold [&:not(:first-child)]:mt-2">{children}</p>,
  h4: ({ children }) => <p className="font-semibold [&:not(:first-child)]:mt-2">{children}</p>,
  code: ({ children }) => <span className="tabular-nums">{children}</span>,
};

const CONSENTITI = ["p", "strong", "em", "ul", "ol", "li", "h1", "h2", "h3", "h4", "code", "br", "del"];

export function TestoAssistente({ testo }: { testo: string }) {
  return (
    <div className="break-words">
      <ReactMarkdown components={COMPONENTI} allowedElements={CONSENTITI} unwrapDisallowed>
        {testo}
      </ReactMarkdown>
    </div>
  );
}
