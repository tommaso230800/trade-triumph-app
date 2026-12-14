import { Download, Share } from "lucide-react";
import { Button } from "@/components/ui/button";
import { consegnaFile, dispositivoTouch, puoCondividere, scaricaFile } from "@/lib/reportStatistiche/consegna";

interface Props {
  file: Blob;
  nome: string;
  /** Testo del pulsante quando il file si scarica (computer). */
  etichettaDownload?: string;
  className?: string;
}

/**
 * Consegna del file con un tocco: su iPhone/iPad apre il foglio di
 * condivisione (Salva su File, Mail, WhatsApp…), sul computer lo scarica.
 * Nessun await prima della condivisione: Safari la permette solo dentro il tocco.
 */
export function PulsanteConsegna({ file, nome, etichettaDownload = "Scarica di nuovo", className }: Props) {
  const touch = dispositivoTouch();
  const condividi = touch && puoCondividere(file, nome);
  return (
    <Button
      className={`h-11 gap-2 ${className ?? ""}`}
      onClick={() => { if (condividi) void consegnaFile(file, nome); else scaricaFile(file, nome); }}
    >
      {condividi ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
      {condividi ? "Salva o condividi" : touch ? "Scarica PDF" : etichettaDownload}
    </Button>
  );
}
