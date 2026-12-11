/**
 * Titolo con l'ultima parola d'accento: nel design Arioso è in corsivo con
 * grazie e nel colore d'accento (classe .titolo-accento in index.css), negli
 * altri design il testo resta identico. I titoli di una sola parola restano
 * senza accento.
 */
export function TitoloAccento({ testo }: { testo: string }) {
  const pulito = testo.trimEnd();
  const i = pulito.lastIndexOf(" ");
  if (i <= 0) return <>{testo}</>;
  return (
    <>
      {pulito.slice(0, i + 1)}
      <span className="titolo-accento">{pulito.slice(i + 1)}</span>
    </>
  );
}
