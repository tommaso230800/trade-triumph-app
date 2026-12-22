// Solo per i client che chiedono gli eventi. Una disconnessione dello schermo
// non deve interrompere la registrazione di un'accettazione già avvenuta.
export type FaseGmail = 'gmail' | 'registrazione';
export function conAvanzamento(
  operazione: (fase: (nome: FaseGmail) => void) => Promise<Response>,
  cors: Record<string, string>,
) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      function scrivi(dati: unknown) {
        try { controller.enqueue(encoder.encode('data: ' + JSON.stringify(dati) + '\n\n')); }
        catch { /* Il client si è scollegato. */ }
      }
      try {
        const response = await operazione(fase => scrivi({ fase }));
        scrivi({ esito: await response.json() });
      } catch {
        scrivi({ esito: { error: 'Esito non disponibile. Controlla la posta inviata in Gmail.' } });
      } finally {
        try { controller.close(); } catch { /* Connessione già chiusa. */ }
      }
    },
  });
  return new Response(stream, { headers: {
    ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no',
  } });
}
