import { Download, Eye, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apriFile, consegnaFile, dispositivoTouch, puoCondividere, scaricaFile } from "@/lib/reportStatistiche/consegna";

interface Props {
  file: Blob;
  nome: string;
  /** Testo del pulsante quando il file si scarica (computer). */
  etichettaDownload?: string;
  className?: string;
}

/**
 * Pulsanti di consegna del file, sempre dentro un tocco (Safari non permette
 * di aprire o condividere un file al termine di un'attesa):
 * - PDF: "Apri PDF" (principale) per guardarlo subito, più "Condividi" su
 *   iPhone/iPad o "Scarica di nuovo" sul computer;
 * - altri file (ZIP): "Salva o condividi" su iPhone/iPad, download sul computer.
 */
export function PulsanteConsegna({ file, nome, etichettaDownload = "Scarica di nuovo", className }: Props) {
  const touch = dispositivoTouch();
  const condividi = touch && puoCondividere(file, nome);
  const pdf = file.type === "application/pdf" || nome.toLowerCase().endsWith(".pdf");

  if (pdf) {
    return (
      <>
        {condividi ? (
          <Button variant="outline" className={`h-11 gap-2 ${className ?? ""}`} onClick={() => void consegnaFile(file, nome)}>
            <Share className="h-4 w-4" /> Condividi
          </Button>
        ) : !touch ? (
          <Button variant="outline" className={`h-11 gap-2 ${className ?? ""}`} onClick={() => scaricaFile(file, nome)}>
            <Download className="h-4 w-4" /> {etichettaDownload}
          </Button>
        ) : null}
        <Button className={`h-11 gap-2 ${className ?? ""}`} onClick={() => apriFile(file, nome)}>
          <Eye className="h-4 w-4" /> Apri PDF
        </Button>
      </>
    );
  }

  return (
    <Button
      className={`h-11 gap-2 ${className ?? ""}`}
      onClick={() => { if (condividi) void consegnaFile(file, nome); else scaricaFile(file, nome); }}
    >
      {condividi ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
      {condividi ? "Salva o condividi" : touch ? "Scarica" : etichettaDownload}
    </Button>
  );
}
