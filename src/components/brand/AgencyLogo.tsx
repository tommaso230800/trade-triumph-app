// Logo dell'agenzia (AMG · Agenzia Mazzi Group), vettoriale e senza font esterni:
// il testo è già convertito in tracciati, quindi resta identico su ogni dispositivo.
// Le parti nere usano currentColor (seguono il colore del testo/tema, es.
// text-sidebar-foreground); il quadrato e i dettagli rossi sono il colore del marchio.
// Tracciati generati dal file del logo: per cambiarlo rigenerali, non ritoccarli a mano.

import { cn } from "@/lib/utils";
import { NERO, ROSSO, VIEWBOX, type AgencyLogoVariant } from "./agencyLogoTracciati";

export type { AgencyLogoVariant };

function Dettagli({ variant }: { variant: AgencyLogoVariant }) {
  if (variant === "completo") {
    return (
      <>
        <rect x="1007" y="179" width="88" height="88" fill={ROSSO}/>
        <path d="M 145.5 451 156 427.2 H 162.7 L 173.2 451 H 166.2 L 158 430.5 H 160.6 L 152.4 451 Z M 151.3 446.4 153 441.4 H 164.7 L 166.4 446.4 Z M 196.7 451.5 Q 193.8 451.5 191.4 450.6 Q 189 449.7 187.3 448 Q 185.5 446.3 184.5 444.1 Q 183.5 441.8 183.5 439.1 Q 183.5 436.4 184.5 434.1 Q 185.5 431.8 187.3 430.2 Q 189 428.5 191.5 427.6 Q 193.9 426.7 196.8 426.7 Q 200.2 426.7 202.8 427.8 Q 205.5 428.9 207.2 431.1 L 202.9 434.9 Q 201.7 433.6 200.3 432.9 Q 198.9 432.3 197.1 432.3 Q 195.6 432.3 194.3 432.8 Q 193.1 433.2 192.2 434.1 Q 191.3 435 190.8 436.3 Q 190.3 437.5 190.3 439.1 Q 190.3 440.6 190.8 441.8 Q 191.3 443.1 192.2 444 Q 193.1 444.9 194.3 445.4 Q 195.6 445.9 197.1 445.9 Q 198.6 445.9 200 445.4 Q 201.4 444.9 202.9 443.7 L 206.7 448.4 Q 204.6 449.9 201.9 450.7 Q 199.2 451.5 196.7 451.5 Z M 206.7 448.4 200.7 447.6 V 438.6 H 206.7 Z M 220.6 451 V 427.2 H 239.3 V 432.4 H 227.2 V 445.8 H 239.7 V 451 Z M 226.8 441.4 V 436.4 H 237.8 V 441.4 Z M 253.1 451 V 427.2 H 258.6 L 271.7 443 H 269.1 V 427.2 H 275.7 V 451 H 270.2 L 257 435.1 H 259.7 V 451 Z M 288.9 451 V 446.8 L 302.9 430.1 L 303.8 432.5 H 289.2 V 427.2 H 309.8 V 431.4 L 295.7 448 L 294.9 445.7 H 310.3 V 451 Z M 322.8 451 V 427.2 H 329.6 V 451 Z M 341.1 451 351.7 427.2 H 358.3 L 368.8 451 H 361.8 L 353.6 430.5 H 356.2 L 348 451 Z M 346.9 446.4 348.6 441.4 H 360.3 L 362 446.4 Z M 399.9 451 V 427.2 H 411.2 Q 415.1 427.2 418.1 428.6 Q 421.1 430.1 422.8 432.8 Q 424.5 435.4 424.5 439.1 Q 424.5 442.7 422.8 445.4 Q 421.1 448.1 418.1 449.5 Q 415.1 451 411.2 451 Z M 406.6 445.6 H 410.9 Q 412.9 445.6 414.4 444.9 Q 416 444.1 416.8 442.6 Q 417.7 441.1 417.7 439.1 Q 417.7 437 416.8 435.5 Q 416 434.1 414.4 433.3 Q 412.9 432.6 410.9 432.6 H 406.6 Z M 437.6 451 V 427.2 H 444.4 V 451 Z M 478.3 451 V 427.2 H 488.9 Q 494.2 427.2 497 429.5 Q 499.8 431.9 499.8 436 Q 499.8 438.7 498.5 440.6 Q 497.2 442.6 494.8 443.6 Q 492.5 444.7 489.2 444.7 H 482 L 485 441.8 V 451 Z M 493 451 487.1 442.3 H 494.3 L 500.2 451 Z M 485 442.6 482 439.5 H 488.8 Q 490.9 439.5 491.9 438.5 Q 493 437.6 493 436 Q 493 434.3 491.9 433.4 Q 490.9 432.5 488.8 432.5 H 482 L 485 429.4 Z M 510.2 451 520.8 427.2 H 527.4 L 537.9 451 H 530.9 L 522.7 430.5 H 525.4 L 517.1 451 Z M 516 446.4 517.7 441.4 H 529.4 L 531.1 446.4 Z M 549.5 451 V 427.2 H 560.4 Q 563.6 427.2 566 428.2 Q 568.4 429.3 569.6 431.3 Q 570.9 433.3 570.9 436 Q 570.9 438.7 569.6 440.7 Q 568.4 442.6 566 443.7 Q 563.6 444.8 560.4 444.8 H 553.2 L 556.2 441.8 V 451 Z M 556.2 442.6 553.2 439.5 H 559.9 Q 562.1 439.5 563.1 438.5 Q 564.1 437.6 564.1 436 Q 564.1 434.3 563.1 433.4 Q 562.1 432.5 559.9 432.5 H 553.2 L 556.2 429.4 Z M 584.2 451 V 427.2 H 595.1 Q 598.3 427.2 600.7 428.2 Q 603.1 429.3 604.4 431.3 Q 605.6 433.3 605.6 436 Q 605.6 438.7 604.4 440.7 Q 603.1 442.6 600.7 443.7 Q 598.3 444.8 595.1 444.8 H 587.9 L 590.9 441.8 V 451 Z M 590.9 442.6 587.9 439.5 H 594.7 Q 596.8 439.5 597.8 438.5 Q 598.8 437.6 598.8 436 Q 598.8 434.3 597.8 433.4 Q 596.8 432.5 594.7 432.5 H 587.9 L 590.9 429.4 Z M 618.9 451 V 427.2 H 629.5 Q 634.7 427.2 637.5 429.5 Q 640.3 431.9 640.3 436 Q 640.3 438.7 639.1 440.6 Q 637.8 442.6 635.4 443.6 Q 633 444.7 629.8 444.7 H 622.6 L 625.6 441.8 V 451 Z M 633.6 451 627.7 442.3 H 634.9 L 640.8 451 Z M 625.6 442.6 622.6 439.5 H 629.4 Q 631.5 439.5 632.5 438.5 Q 633.5 437.6 633.5 436 Q 633.5 434.3 632.5 433.4 Q 631.5 432.5 629.4 432.5 H 622.6 L 625.6 429.4 Z M 653.7 451 V 427.2 H 672.4 V 432.4 H 660.3 V 445.8 H 672.8 V 451 Z M 659.9 441.4 V 436.4 H 670.9 V 441.4 Z M 694.5 451.5 Q 691.6 451.5 688.9 450.7 Q 686.2 450 684.5 448.9 L 686.7 443.9 Q 688.3 444.9 690.4 445.6 Q 692.5 446.2 694.6 446.2 Q 696 446.2 696.8 446 Q 697.7 445.7 698.1 445.3 Q 698.4 444.9 698.4 444.3 Q 698.4 443.5 697.7 443 Q 697 442.5 695.8 442.2 Q 694.6 441.9 693.1 441.6 Q 691.7 441.3 690.2 440.8 Q 688.8 440.3 687.6 439.6 Q 686.4 438.8 685.7 437.6 Q 684.9 436.3 684.9 434.4 Q 684.9 432.3 686.1 430.5 Q 687.3 428.8 689.6 427.8 Q 691.9 426.7 695.5 426.7 Q 697.8 426.7 700.1 427.2 Q 702.3 427.8 704.1 428.8 L 702 433.8 Q 700.3 432.9 698.7 432.4 Q 697 431.9 695.4 431.9 Q 694 431.9 693.2 432.2 Q 692.3 432.5 691.9 433 Q 691.6 433.5 691.6 434.1 Q 691.6 434.9 692.3 435.3 Q 693 435.8 694.2 436.1 Q 695.5 436.4 696.9 436.7 Q 698.3 437 699.8 437.4 Q 701.2 437.9 702.4 438.7 Q 703.6 439.4 704.4 440.7 Q 705.1 441.9 705.1 443.8 Q 705.1 445.9 703.9 447.6 Q 702.7 449.4 700.4 450.4 Q 698.1 451.5 694.5 451.5 Z M 717.8 451 V 427.2 H 736.5 V 432.4 H 724.5 V 445.8 H 736.9 V 451 Z M 724 441.4 V 436.4 H 735.1 V 441.4 Z M 750.3 451 V 427.2 H 755.8 L 769 443 H 766.4 V 427.2 H 773 V 451 H 767.4 L 754.3 435.1 H 756.9 V 451 Z M 792.4 451 V 432.5 H 785.1 V 427.2 H 806.4 V 432.5 H 799.1 V 451 Z M 815.7 451 826.2 427.2 H 832.9 L 843.4 451 H 836.4 L 828.2 430.5 H 830.8 L 822.6 451 Z M 821.5 446.4 823.2 441.4 H 834.8 L 836.6 446.4 Z M 854.9 451 V 427.2 H 860.5 L 873.6 443 H 871 V 427.2 H 877.6 V 451 H 872.1 L 858.9 435.1 H 861.5 V 451 Z M 890.8 451 V 446.8 L 904.8 430.1 L 905.6 432.5 H 891.1 V 427.2 H 911.6 V 431.4 L 897.6 448 L 896.8 445.7 H 912.1 V 451 Z M 921.9 451 932.4 427.2 H 939 L 949.6 451 H 942.5 L 934.3 430.5 H 937 L 928.7 451 Z M 927.6 446.4 929.3 441.4 H 941 L 942.7 446.4 Z" fill={ROSSO}/>
        <rect x="41.4" y="520.4" width="1012.1" height="4.4" fill="currentColor"/>
        <g transform="translate(111.7 578.1) scale(2.1579)"><path d="M12 5 V14 M17.5 5 V14 M23 5 V14 M12 14 Q12 21 17.5 21 Q23 21 23 14 M17.5 21 V43" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M31 4 Q41 9 41 25 H31 Z" fill={ROSSO}/>
        <path d="M33.5 29 V43" fill="none" stroke={ROSSO} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        </g>
        <g transform="translate(367.7 578.1) scale(2.1579)"><path d="M20.5 4 H27.5 V13 Q34 17 34 24 V41 Q34 44 31 44 H17 Q14 44 14 41 V24 Q14 17 20.5 13 Z" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        <rect x="14" y="26" width="20" height="9" fill={ROSSO}/>
        </g>
        <g transform="translate(623.7 578.1) scale(2.1579)"><rect x="6" y="27" width="16" height="13" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        <rect x="26" y="27" width="16" height="13" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        <rect x="15" y="8" width="18" height="15" fill={ROSSO}/>
        <path d="M3 44.5 H45" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        </g>
        <g transform="translate(879.7 578.1) scale(2.1579)"><path d="M3 7 H9.5 L14.5 31 H39" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M12 13 H44 L40 26 H14.5 Z" fill={ROSSO}/>
        <circle cx="17.5" cy="39.5" r="3.6" fill="currentColor"/>
        <circle cx="36" cy="39.5" r="3.6" fill="currentColor"/>
        </g>
      </>
    );
  }
  return <rect x="1007" y="179" width="88" height="88" fill={ROSSO}/>;
}

interface AgencyLogoProps {
  /** marchio = solo "AMG."; compatto = con il nome; completo = con attività e icone dei settori */
  variant?: AgencyLogoVariant;
  className?: string;
  /** Testo per i lettori di schermo; vuoto se il logo è decorativo */
  title?: string;
}

export function AgencyLogo({ variant = "compatto", className, title = "Agenzia Mazzi Group" }: AgencyLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={VIEWBOX[variant]}
      className={cn("block h-auto", className)}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      <path d={NERO[variant]} fill="currentColor" />
      <Dettagli variant={variant} />
    </svg>
  );
}

export default AgencyLogo;
