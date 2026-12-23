export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      accepted_commercial_conditions: {
        Row: {
          accepted_on: string
          company_id: string
          content: NonNullable<Json>
          created_at: string
          customer_id: string
          id: string
          proposal_id: string
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          accepted_on: string
          company_id: string
          content: NonNullable<Json>
          created_at?: string
          customer_id: string
          id?: string
          proposal_id: string
          user_id: string
          year: number
        }
        Update: {
          accepted_on?: string
          company_id?: string
          content?: NonNullable<Json>
          created_at?: string
          customer_id?: string
          id?: string
          proposal_id?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "accepted_commercial_conditions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accepted_commercial_conditions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accepted_commercial_conditions_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: true
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_members: {
        Row: {
          active: boolean
          created_at: string
          full_name: string
          internal_identity: boolean
          is_owner: boolean
          updated_at: string
          user_id: string
          username: string
          username_norm: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          full_name: string
          internal_identity?: boolean
          is_owner?: boolean
          updated_at?: string
          user_id: string
          username: string
          username_norm?: never
        }
        Update: {
          active?: boolean
          created_at?: string
          full_name?: string
          internal_identity?: boolean
          is_owner?: boolean
          updated_at?: string
          user_id?: string
          username?: string
          username_norm?: never
        }
        Relationships: []
      }
      agente_email_collegamento: {
        Row: {
          creato_at: string
          revocato_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          creato_at?: string
          revocato_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          creato_at?: string
          revocato_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      agente_email_fonti: {
        Row: {
          azienda_id: string | null
          bozza_id: string | null
          canvass_id: string | null
          chiave: string
          cliente_id: string | null
          conferma_id: string | null
          creato_at: string
          da_verificare: string | null
          documento_id: string | null
          documento_nome: string | null
          email_data: string
          email_mittente: string | null
          email_oggetto: string | null
          id: string
          lotto: string | null
          messaggio_rif: string
          motivo: NonNullable<Json>
          ordine_id: string | null
          promemoria_id: string | null
          scadenza_id: string | null
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          bozza_id?: string | null
          canvass_id?: string | null
          chiave: string
          cliente_id?: string | null
          conferma_id?: string | null
          creato_at?: string
          da_verificare?: string | null
          documento_id?: string | null
          documento_nome?: string | null
          email_data: string
          email_mittente?: string | null
          email_oggetto?: string | null
          id?: string
          lotto?: string | null
          messaggio_rif: string
          motivo?: NonNullable<Json>
          ordine_id?: string | null
          promemoria_id?: string | null
          scadenza_id?: string | null
          tipo: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          bozza_id?: string | null
          canvass_id?: string | null
          chiave?: string
          cliente_id?: string | null
          conferma_id?: string | null
          creato_at?: string
          da_verificare?: string | null
          documento_id?: string | null
          documento_nome?: string | null
          email_data?: string
          email_mittente?: string | null
          email_oggetto?: string | null
          id?: string
          lotto?: string | null
          messaggio_rif?: string
          motivo?: NonNullable<Json>
          ordine_id?: string | null
          promemoria_id?: string | null
          scadenza_id?: string | null
          tipo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agente_email_fonti_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_bozza_id_fkey"
            columns: ["bozza_id"]
            isOneToOne: false
            referencedRelation: "ordini_bozze"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_canvass_id_fkey"
            columns: ["canvass_id"]
            isOneToOne: false
            referencedRelation: "canvass"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_conferma_id_fkey"
            columns: ["conferma_id"]
            isOneToOne: false
            referencedRelation: "ordini_conferme"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_promemoria_id_fkey"
            columns: ["promemoria_id"]
            isOneToOne: false
            referencedRelation: "ai_promemoria"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agente_email_fonti_scadenza_id_fkey"
            columns: ["scadenza_id"]
            isOneToOne: false
            referencedRelation: "scadenziario_fatture"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_activity_log: {
        Row: {
          azioni_confermate: Json | null
          azioni_proposte: Json | null
          created_at: string
          id: string
          input_originale: string
          messaggio_errore: string | null
          risultato_analisi: Json | null
          stato: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azioni_confermate?: Json | null
          azioni_proposte?: Json | null
          created_at?: string
          id?: string
          input_originale: string
          messaggio_errore?: string | null
          risultato_analisi?: Json | null
          stato?: string
          user_id: string
        }
        Update: {
          azioni_confermate?: Json | null
          azioni_proposte?: Json | null
          created_at?: string
          id?: string
          input_originale?: string
          messaggio_errore?: string | null
          risultato_analisi?: Json | null
          stato?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_attivita: {
        Row: {
          azienda_id: string | null
          cliente_id: string | null
          created_at: string
          data_attivita: string
          id: string
          priorita: string
          prossima_azione: string | null
          riepilogo: string
          stato: string
          tipo_attivita: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          data_attivita?: string
          id?: string
          priorita?: string
          prossima_azione?: string | null
          riepilogo: string
          stato?: string
          tipo_attivita?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          data_attivita?: string
          id?: string
          priorita?: string
          prossima_azione?: string | null
          riepilogo?: string
          stato?: string
          tipo_attivita?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_attivita_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_attivita_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_promemoria: {
        Row: {
          attivita_id: string | null
          azienda_id: string | null
          cliente_id: string | null
          created_at: string
          data_promemoria: string
          descrizione: string | null
          id: string
          priorita: string
          scadenza_al: string | null
          scadenza_dal: string | null
          senza_scadenza: boolean
          stato: string
          titolo: string
          tocca_a: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attivita_id?: string | null
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          data_promemoria: string
          descrizione?: string | null
          id?: string
          priorita?: string
          scadenza_al?: string | null
          scadenza_dal?: string | null
          senza_scadenza?: boolean
          stato?: string
          titolo: string
          tocca_a?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          attivita_id?: string | null
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          data_promemoria?: string
          descrizione?: string | null
          id?: string
          priorita?: string
          scadenza_al?: string | null
          scadenza_dal?: string | null
          senza_scadenza?: boolean
          stato?: string
          titolo?: string
          tocca_a?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_promemoria_attivita_id_fkey"
            columns: ["attivita_id"]
            isOneToOne: false
            referencedRelation: "ai_attivita"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_promemoria_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_promemoria_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      assistente_automazioni: {
        Row: {
          attiva: boolean
          created_at: string
          giorni: number[]
          opzioni: NonNullable<Json>
          ora: string
          tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attiva?: boolean
          created_at?: string
          giorni?: number[]
          opzioni?: NonNullable<Json>
          ora?: string
          tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attiva?: boolean
          created_at?: string
          giorni?: number[]
          opzioni?: NonNullable<Json>
          ora?: string
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      assistente_azioni: {
        Row: {
          automatica: boolean
          conversazione_id: string | null
          created_at: string
          dati: NonNullable<Json>
          errore: string | null
          eseguita_at: string | null
          esito: NonNullable<Json>
          id: string
          stato: string
          tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          automatica?: boolean
          conversazione_id?: string | null
          created_at?: string
          dati?: NonNullable<Json>
          errore?: string | null
          eseguita_at?: string | null
          esito?: NonNullable<Json>
          id: string
          stato?: string
          tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          automatica?: boolean
          conversazione_id?: string | null
          created_at?: string
          dati?: NonNullable<Json>
          errore?: string | null
          eseguita_at?: string | null
          esito?: NonNullable<Json>
          id?: string
          stato?: string
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistente_azioni_conversazione_id_fkey"
            columns: ["conversazione_id"]
            isOneToOne: false
            referencedRelation: "assistente_conversazioni"
            referencedColumns: ["id"]
          },
        ]
      }
      assistente_conversazioni: {
        Row: {
          created_at: string
          id: string
          titolo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          titolo?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          titolo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      assistente_impostazioni: {
        Row: {
          created_at: string
          max_notifiche_giorno: number
          memoria_attiva: boolean
          modalita: string
          nome: string
          permessi: NonNullable<Json>
          silenzio_al: string | null
          silenzio_dal: string | null
          tetto_giorno: number | null
          tetto_token_mese: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          max_notifiche_giorno?: number
          memoria_attiva?: boolean
          modalita?: string
          nome?: string
          permessi?: NonNullable<Json>
          silenzio_al?: string | null
          silenzio_dal?: string | null
          tetto_giorno?: number | null
          tetto_token_mese?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          max_notifiche_giorno?: number
          memoria_attiva?: boolean
          modalita?: string
          nome?: string
          permessi?: NonNullable<Json>
          silenzio_al?: string | null
          silenzio_dal?: string | null
          tetto_giorno?: number | null
          tetto_token_mese?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      assistente_memoria: {
        Row: {
          ambito: string
          attiva: boolean
          azienda_id: string | null
          cliente_id: string | null
          condivisa: boolean
          conversazione_id: string | null
          created_at: string
          id: string
          origine: string
          testo: string
          tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ambito?: string
          attiva?: boolean
          azienda_id?: string | null
          cliente_id?: string | null
          condivisa?: boolean
          conversazione_id?: string | null
          created_at?: string
          id?: string
          origine?: string
          testo: string
          tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ambito?: string
          attiva?: boolean
          azienda_id?: string | null
          cliente_id?: string | null
          condivisa?: boolean
          conversazione_id?: string | null
          created_at?: string
          id?: string
          origine?: string
          testo?: string
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistente_memoria_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistente_memoria_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistente_memoria_conversazione_id_fkey"
            columns: ["conversazione_id"]
            isOneToOne: false
            referencedRelation: "assistente_conversazioni"
            referencedColumns: ["id"]
          },
        ]
      }
      assistente_messaggi: {
        Row: {
          conversazione_id: string
          created_at: string
          extra: NonNullable<Json>
          fonti: NonNullable<Json>
          id: string
          proposte: NonNullable<Json>
          ruolo: string
          testo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversazione_id: string
          created_at?: string
          extra?: NonNullable<Json>
          fonti?: NonNullable<Json>
          id?: string
          proposte?: NonNullable<Json>
          ruolo: string
          testo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          conversazione_id?: string
          created_at?: string
          extra?: NonNullable<Json>
          fonti?: NonNullable<Json>
          id?: string
          proposte?: NonNullable<Json>
          ruolo?: string
          testo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistente_messaggi_conversazione_id_fkey"
            columns: ["conversazione_id"]
            isOneToOne: false
            referencedRelation: "assistente_conversazioni"
            referencedColumns: ["id"]
          },
        ]
      }
      assistente_processi: {
        Row: {
          automazione: string | null
          chiamate_ai: number
          chiave: string | null
          conversazione_id: string | null
          costo: number | null
          created_at: string
          errore: string | null
          esito: NonNullable<Json>
          finito_at: string | null
          id: string
          iniziato_at: string | null
          lease_fino: string | null
          modello: string | null
          passi: NonNullable<Json>
          prossimo_tentativo: string
          stato: string
          tentativi: number
          tipo: string
          titolo: string
          token_ingresso: number | null
          token_uscita: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          automazione?: string | null
          chiamate_ai?: number
          chiave?: string | null
          conversazione_id?: string | null
          costo?: number | null
          created_at?: string
          errore?: string | null
          esito?: NonNullable<Json>
          finito_at?: string | null
          id?: string
          iniziato_at?: string | null
          lease_fino?: string | null
          modello?: string | null
          passi?: NonNullable<Json>
          prossimo_tentativo?: string
          stato?: string
          tentativi?: number
          tipo: string
          titolo: string
          token_ingresso?: number | null
          token_uscita?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          automazione?: string | null
          chiamate_ai?: number
          chiave?: string | null
          conversazione_id?: string | null
          costo?: number | null
          created_at?: string
          errore?: string | null
          esito?: NonNullable<Json>
          finito_at?: string | null
          id?: string
          iniziato_at?: string | null
          lease_fino?: string | null
          modello?: string | null
          passi?: NonNullable<Json>
          prossimo_tentativo?: string
          stato?: string
          tentativi?: number
          tipo?: string
          titolo?: string
          token_ingresso?: number | null
          token_uscita?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistente_processi_conversazione_id_fkey"
            columns: ["conversazione_id"]
            isOneToOne: false
            referencedRelation: "assistente_conversazioni"
            referencedColumns: ["id"]
          },
        ]
      }
      azienda_order_email_settings: {
        Row: {
          azienda_id: string
          body_template: string
          cc_addresses: string[]
          reply_to: string
          sender_name: string
          signature: string
          subject_template: string
          to_addresses: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          body_template?: string
          cc_addresses?: string[]
          reply_to?: string
          sender_name?: string
          signature?: string
          subject_template?: string
          to_addresses?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string
          body_template?: string
          cc_addresses?: string[]
          reply_to?: string
          sender_name?: string
          signature?: string
          subject_template?: string
          to_addresses?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "azienda_order_email_settings_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: true
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      aziende: {
        Row: {
          citta: string | null
          colore: string | null
          created_at: string | null
          default_sc1: number
          default_sc2: number
          default_sc3: number
          deleted_at: string | null
          email: string | null
          id: string
          indirizzo: string | null
          logo_url: string | null
          nome: string
          partita_iva: string | null
          prodotti: number | null
          provvigione_percentuale: number | null
          settore: string | null
          status: Database["public"]["Enums"]["company_status"] | null
          telefono: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          citta?: string | null
          colore?: string | null
          created_at?: string | null
          default_sc1?: number
          default_sc2?: number
          default_sc3?: number
          deleted_at?: string | null
          email?: string | null
          id?: string
          indirizzo?: string | null
          logo_url?: string | null
          nome: string
          partita_iva?: string | null
          prodotti?: number | null
          provvigione_percentuale?: number | null
          settore?: string | null
          status?: Database["public"]["Enums"]["company_status"] | null
          telefono?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          citta?: string | null
          colore?: string | null
          created_at?: string | null
          default_sc1?: number
          default_sc2?: number
          default_sc3?: number
          deleted_at?: string | null
          email?: string | null
          id?: string
          indirizzo?: string | null
          logo_url?: string | null
          nome?: string
          partita_iva?: string | null
          prodotti?: number | null
          provvigione_percentuale?: number | null
          settore?: string | null
          status?: Database["public"]["Enums"]["company_status"] | null
          telefono?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      aziende_alias: {
        Row: {
          azienda_id: string
          created_at: string
          denominazione_alternativa: string
          id: string
          match_count: number
          partita_iva: string | null
          source: string
          ultimo_match: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          created_at?: string
          denominazione_alternativa: string
          id?: string
          match_count?: number
          partita_iva?: string | null
          source?: string
          ultimo_match?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string
          created_at?: string
          denominazione_alternativa?: string
          id?: string
          match_count?: number
          partita_iva?: string | null
          source?: string
          ultimo_match?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "aziende_alias_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      aziende_email_contatti: {
        Row: {
          azienda_id: string
          created_at: string
          created_by: string | null
          default_cc: boolean
          default_to: boolean
          email: string
          id: string
          nome: string
          ruolo: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          created_at?: string
          created_by?: string | null
          default_cc?: boolean
          default_to?: boolean
          email: string
          id?: string
          nome: string
          ruolo?: string | null
          updated_at?: string
          user_id?: string
        }
        Update: {
          azienda_id?: string
          created_at?: string
          created_by?: string | null
          default_cc?: boolean
          default_to?: boolean
          email?: string
          id?: string
          nome?: string
          ruolo?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "aziende_email_contatti_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          azienda_id: string | null
          created_at: string
          id: string
          name: string
          notes: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brands_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      canvass: {
        Row: {
          attivo: boolean
          azienda_id: string
          cartoni_acquisto: number | null
          cartoni_omaggio: number | null
          commercial_terms: Json | null
          created_at: string
          data_fine: string
          data_inizio: string
          descrizione: string | null
          id: string
          nome: string
          proposal_id: string | null
          tipo: string
          tutti_clienti: boolean
          updated_at: string
          user_id: string
          valore: number
        }
        ComputedFields: never
        Insert: {
          attivo?: boolean
          azienda_id: string
          cartoni_acquisto?: number | null
          cartoni_omaggio?: number | null
          commercial_terms?: Json | null
          created_at?: string
          data_fine: string
          data_inizio: string
          descrizione?: string | null
          id?: string
          nome: string
          proposal_id?: string | null
          tipo: string
          tutti_clienti?: boolean
          updated_at?: string
          user_id: string
          valore?: number
        }
        Update: {
          attivo?: boolean
          azienda_id?: string
          cartoni_acquisto?: number | null
          cartoni_omaggio?: number | null
          commercial_terms?: Json | null
          created_at?: string
          data_fine?: string
          data_inizio?: string
          descrizione?: string | null
          id?: string
          nome?: string
          proposal_id?: string | null
          tipo?: string
          tutti_clienti?: boolean
          updated_at?: string
          user_id?: string
          valore?: number
        }
        Relationships: [
          {
            foreignKeyName: "canvass_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "canvass_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      canvass_clienti: {
        Row: {
          canvass_id: string
          cliente_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canvass_id: string
          cliente_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          canvass_id?: string
          cliente_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "canvass_clienti_canvass_id_fkey"
            columns: ["canvass_id"]
            isOneToOne: false
            referencedRelation: "canvass"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "canvass_clienti_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      canvass_periodi: {
        Row: {
          canvass_id: string
          created_at: string
          data_fine: string
          data_inizio: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canvass_id: string
          created_at?: string
          data_fine: string
          data_inizio: string
          id?: string
          user_id: string
        }
        Update: {
          canvass_id?: string
          created_at?: string
          data_fine?: string
          data_inizio?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "canvass_periodi_canvass_id_fkey"
            columns: ["canvass_id"]
            isOneToOne: false
            referencedRelation: "canvass"
            referencedColumns: ["id"]
          },
        ]
      }
      canvass_prodotti: {
        Row: {
          canvass_id: string
          created_at: string
          id: string
          prodotto_id: string
          user_id: string
          valore_override: number | null
        }
        ComputedFields: never
        Insert: {
          canvass_id: string
          created_at?: string
          id?: string
          prodotto_id: string
          user_id: string
          valore_override?: number | null
        }
        Update: {
          canvass_id?: string
          created_at?: string
          id?: string
          prodotto_id?: string
          user_id?: string
          valore_override?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "canvass_prodotti_canvass_id_fkey"
            columns: ["canvass_id"]
            isOneToOne: false
            referencedRelation: "canvass"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "canvass_prodotti_prodotto_id_fkey"
            columns: ["prodotto_id"]
            isOneToOne: false
            referencedRelation: "prodotti"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_cliente_messaggi: {
        Row: {
          azioni: NonNullable<Json>
          cliente_id: string
          created_at: string
          id: string
          ruolo: string
          testo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azioni?: NonNullable<Json>
          cliente_id: string
          created_at?: string
          id?: string
          ruolo: string
          testo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          azioni?: NonNullable<Json>
          cliente_id?: string
          created_at?: string
          id?: string
          ruolo?: string
          testo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_cliente_messaggi_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      client_notes: {
        Row: {
          category: string
          client_id: string
          created_at: string
          id: string
          note: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          client_id: string
          created_at?: string
          id?: string
          note: string
          user_id: string
        }
        Update: {
          category?: string
          client_id?: string
          created_at?: string
          id?: string
          note?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      client_visits: {
        Row: {
          azioni_future: string | null
          client_id: string
          created_at: string
          data_visita: string
          esito: string | null
          id: string
          note_visita: string | null
          titolo: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azioni_future?: string | null
          client_id: string
          created_at?: string
          data_visita?: string
          esito?: string | null
          id?: string
          note_visita?: string | null
          titolo?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          azioni_future?: string | null
          client_id?: string
          created_at?: string
          data_visita?: string
          esito?: string | null
          id?: string
          note_visita?: string | null
          titolo?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_visits_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      clienti: {
        Row: {
          affidabilita_score: number | null
          affidabilita_updated_at: string | null
          azienda: string | null
          blocco_provvigione: boolean
          budget_promo_percentuale: number | null
          cap: string | null
          citta: string | null
          codice_sdi: string | null
          condizioni_attive: string[] | null
          consorzio: string | null
          costo_promo_totale: number | null
          created_at: string | null
          deleted_at: string | null
          email: string | null
          email_aggiuntive: string[] | null
          fatturato: number | null
          fatturato_2025: number | null
          fatturato_target: number | null
          geocoded_at: string | null
          id: string
          indirizzo: string | null
          latitudine: number | null
          livello_relazione: number | null
          longitudine: number | null
          motivo_blocco: string | null
          n_promo_concesse: number | null
          nome: string
          obiezione_principale: string | null
          ordini_count: number | null
          partita_iva: string | null
          pec: string | null
          potenziale_cliente: string | null
          provincia: string | null
          sconto_max_policy: number | null
          status: Database["public"]["Enums"]["client_status"] | null
          telefono: string | null
          tipologia_cliente: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          affidabilita_score?: number | null
          affidabilita_updated_at?: string | null
          azienda?: string | null
          blocco_provvigione?: boolean
          budget_promo_percentuale?: number | null
          cap?: string | null
          citta?: string | null
          codice_sdi?: string | null
          condizioni_attive?: string[] | null
          consorzio?: string | null
          costo_promo_totale?: number | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          email_aggiuntive?: string[] | null
          fatturato?: number | null
          fatturato_2025?: number | null
          fatturato_target?: number | null
          geocoded_at?: string | null
          id?: string
          indirizzo?: string | null
          latitudine?: number | null
          livello_relazione?: number | null
          longitudine?: number | null
          motivo_blocco?: string | null
          n_promo_concesse?: number | null
          nome: string
          obiezione_principale?: string | null
          ordini_count?: number | null
          partita_iva?: string | null
          pec?: string | null
          potenziale_cliente?: string | null
          provincia?: string | null
          sconto_max_policy?: number | null
          status?: Database["public"]["Enums"]["client_status"] | null
          telefono?: string | null
          tipologia_cliente?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          affidabilita_score?: number | null
          affidabilita_updated_at?: string | null
          azienda?: string | null
          blocco_provvigione?: boolean
          budget_promo_percentuale?: number | null
          cap?: string | null
          citta?: string | null
          codice_sdi?: string | null
          condizioni_attive?: string[] | null
          consorzio?: string | null
          costo_promo_totale?: number | null
          created_at?: string | null
          deleted_at?: string | null
          email?: string | null
          email_aggiuntive?: string[] | null
          fatturato?: number | null
          fatturato_2025?: number | null
          fatturato_target?: number | null
          geocoded_at?: string | null
          id?: string
          indirizzo?: string | null
          latitudine?: number | null
          livello_relazione?: number | null
          longitudine?: number | null
          motivo_blocco?: string | null
          n_promo_concesse?: number | null
          nome?: string
          obiezione_principale?: string | null
          ordini_count?: number | null
          partita_iva?: string | null
          pec?: string | null
          potenziale_cliente?: string | null
          provincia?: string | null
          sconto_max_policy?: number | null
          status?: Database["public"]["Enums"]["client_status"] | null
          telefono?: string | null
          tipologia_cliente?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      clienti_alias: {
        Row: {
          azienda_id: string | null
          cliente_id: string
          codice_cliente_aziendale: string | null
          codice_fiscale: string | null
          created_at: string
          denominazione_alternativa: string | null
          id: string
          match_count: number
          note: string | null
          partita_iva: string | null
          source: string
          ultimo_match: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          cliente_id: string
          codice_cliente_aziendale?: string | null
          codice_fiscale?: string | null
          created_at?: string
          denominazione_alternativa?: string | null
          id?: string
          match_count?: number
          note?: string | null
          partita_iva?: string | null
          source?: string
          ultimo_match?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          cliente_id?: string
          codice_cliente_aziendale?: string | null
          codice_fiscale?: string | null
          created_at?: string
          denominazione_alternativa?: string | null
          id?: string
          match_count?: number
          note?: string | null
          partita_iva?: string | null
          source?: string
          ultimo_match?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clienti_alias_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clienti_alias_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      clienti_fusioni: {
        Row: {
          annullata_at: string | null
          annullata_da: string | null
          backup: Json | null
          cliente_tenuto: string | null
          cliente_unito: string | null
          dopo: Json | null
          eseguita_at: string
          eseguita_da: string | null
          id: string
          nome_tenuto: string | null
          nome_unito: string | null
          note: string | null
          origine: string
          prima: Json | null
          rimossi: NonNullable<Json>
          spostamenti: NonNullable<Json>
          stato: string
        }
        ComputedFields: never
        Insert: {
          annullata_at?: string | null
          annullata_da?: string | null
          backup?: Json | null
          cliente_tenuto?: string | null
          cliente_unito?: string | null
          dopo?: Json | null
          eseguita_at?: string
          eseguita_da?: string | null
          id?: string
          nome_tenuto?: string | null
          nome_unito?: string | null
          note?: string | null
          origine?: string
          prima?: Json | null
          rimossi?: NonNullable<Json>
          spostamenti?: NonNullable<Json>
          stato: string
        }
        Update: {
          annullata_at?: string | null
          annullata_da?: string | null
          backup?: Json | null
          cliente_tenuto?: string | null
          cliente_unito?: string | null
          dopo?: Json | null
          eseguita_at?: string
          eseguita_da?: string | null
          id?: string
          nome_tenuto?: string | null
          nome_unito?: string | null
          note?: string | null
          origine?: string
          prima?: Json | null
          rimossi?: NonNullable<Json>
          spostamenti?: NonNullable<Json>
          stato?: string
        }
        Relationships: []
      }
      commercial_proposals: {
        Row: {
          apply_conditions: boolean | null
          apply_prices: boolean | null
          company_id: string
          content: NonNullable<Json>
          created_at: string
          customer_id: string | null
          id: string
          kind: string
          parent_id: string | null
          pdf_document_id: string | null
          pdf_version: number | null
          status: string
          title: string
          updated_at: string
          user_id: string
          valid_from: string | null
          valid_until: string | null
          version: number
          year: number
        }
        ComputedFields: never
        Insert: {
          apply_conditions?: boolean | null
          apply_prices?: boolean | null
          company_id: string
          content?: NonNullable<Json>
          created_at?: string
          customer_id?: string | null
          id?: string
          kind?: string
          parent_id?: string | null
          pdf_document_id?: string | null
          pdf_version?: number | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
          valid_from?: string | null
          valid_until?: string | null
          version?: number
          year: number
        }
        Update: {
          apply_conditions?: boolean | null
          apply_prices?: boolean | null
          company_id?: string
          content?: NonNullable<Json>
          created_at?: string
          customer_id?: string | null
          id?: string
          kind?: string
          parent_id?: string | null
          pdf_document_id?: string | null
          pdf_version?: number | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          valid_from?: string | null
          valid_until?: string | null
          version?: number
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "commercial_proposals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_proposals_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_proposals_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commercial_proposals_pdf_document_id_fkey"
            columns: ["pdf_document_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_receipts: {
        Row: {
          bank_amount: number | null
          created_at: string
          document_id: string | null
          enasarco_withheld: number | null
          gross_amount: number
          id: string
          notes: string | null
          other_deductions: number | null
          received_on: string
          request_id: string
          source: string
          source_id: string
          stamp: number | null
          user_id: string
          vat: number | null
          verification: string
          withholding: number | null
        }
        ComputedFields: never
        Insert: {
          bank_amount?: number | null
          created_at?: string
          document_id?: string | null
          enasarco_withheld?: number | null
          gross_amount: number
          id?: string
          notes?: string | null
          other_deductions?: number | null
          received_on: string
          request_id?: string
          source: string
          source_id: string
          stamp?: number | null
          user_id?: string
          vat?: number | null
          verification?: string
          withholding?: number | null
        }
        Update: {
          bank_amount?: number | null
          created_at?: string
          document_id?: string | null
          enasarco_withheld?: number | null
          gross_amount?: number
          id?: string
          notes?: string | null
          other_deductions?: number | null
          received_on?: string
          request_id?: string
          source?: string
          source_id?: string
          stamp?: number | null
          user_id?: string
          vat?: number | null
          verification?: string
          withholding?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_receipts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
        ]
      }
      competitor_products: {
        Row: {
          agente_concorrente: string | null
          categoria: string | null
          cliente_id: string
          condizioni: string | null
          created_at: string
          formato: string | null
          foto_url: string | null
          frequenza: string | null
          id: string
          last_updated_at: string | null
          marca: string | null
          margine_stimato: number | null
          nome: string
          nostro_prezzo: number | null
          nostro_prodotto_id: string | null
          note: string | null
          omaggi: string | null
          pagamento: string | null
          prezzo_acquisto: number | null
          prezzo_vendita: number | null
          priorita: string | null
          punti_deboli: string | null
          punti_forti: string | null
          quantita_abituale: string | null
          sconto: number | null
          soddisfazione: number | null
          stato: string | null
          updated_at: string
          user_id: string
          vantaggio: string | null
        }
        ComputedFields: never
        Insert: {
          agente_concorrente?: string | null
          categoria?: string | null
          cliente_id: string
          condizioni?: string | null
          created_at?: string
          formato?: string | null
          foto_url?: string | null
          frequenza?: string | null
          id?: string
          last_updated_at?: string | null
          marca?: string | null
          margine_stimato?: number | null
          nome: string
          nostro_prezzo?: number | null
          nostro_prodotto_id?: string | null
          note?: string | null
          omaggi?: string | null
          pagamento?: string | null
          prezzo_acquisto?: number | null
          prezzo_vendita?: number | null
          priorita?: string | null
          punti_deboli?: string | null
          punti_forti?: string | null
          quantita_abituale?: string | null
          sconto?: number | null
          soddisfazione?: number | null
          stato?: string | null
          updated_at?: string
          user_id: string
          vantaggio?: string | null
        }
        Update: {
          agente_concorrente?: string | null
          categoria?: string | null
          cliente_id?: string
          condizioni?: string | null
          created_at?: string
          formato?: string | null
          foto_url?: string | null
          frequenza?: string | null
          id?: string
          last_updated_at?: string | null
          marca?: string | null
          margine_stimato?: number | null
          nome?: string
          nostro_prezzo?: number | null
          nostro_prodotto_id?: string | null
          note?: string | null
          omaggi?: string | null
          pagamento?: string | null
          prezzo_acquisto?: number | null
          prezzo_vendita?: number | null
          priorita?: string | null
          punti_deboli?: string | null
          punti_forti?: string | null
          quantita_abituale?: string | null
          sconto?: number | null
          soddisfazione?: number | null
          stato?: string | null
          updated_at?: string
          user_id?: string
          vantaggio?: string | null
        }
        Relationships: []
      }
      comunicazioni_log: {
        Row: {
          canale: string
          cliente_id: string | null
          contenuto: string | null
          created_at: string
          destinatario: string | null
          id: string
          inviata_at: string
          oggetto: string | null
          stato: string
          template: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canale: string
          cliente_id?: string | null
          contenuto?: string | null
          created_at?: string
          destinatario?: string | null
          id?: string
          inviata_at?: string
          oggetto?: string | null
          stato?: string
          template?: string | null
          user_id: string
        }
        Update: {
          canale?: string
          cliente_id?: string | null
          contenuto?: string | null
          created_at?: string
          destinatario?: string | null
          id?: string
          inviata_at?: string
          oggetto?: string | null
          stato?: string
          template?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comunicazioni_log_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      contratti_clienti: {
        Row: {
          anno: number
          azienda_id: string
          cliente_id: string
          consorzio: string | null
          created_at: string
          cumulabile_arretrati: boolean
          deleted_at: string | null
          id: string
          is_consorzio: boolean
          note: string | null
          percentuale_premio: number
          proposal_id: string | null
          qta_base: number | null
          qta_omaggio: number | null
          soglia_fatturato: number | null
          unita_omaggio: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anno: number
          azienda_id: string
          cliente_id: string
          consorzio?: string | null
          created_at?: string
          cumulabile_arretrati?: boolean
          deleted_at?: string | null
          id?: string
          is_consorzio?: boolean
          note?: string | null
          percentuale_premio?: number
          proposal_id?: string | null
          qta_base?: number | null
          qta_omaggio?: number | null
          soglia_fatturato?: number | null
          unita_omaggio?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          anno?: number
          azienda_id?: string
          cliente_id?: string
          consorzio?: string | null
          created_at?: string
          cumulabile_arretrati?: boolean
          deleted_at?: string | null
          id?: string
          is_consorzio?: boolean
          note?: string | null
          percentuale_premio?: number
          proposal_id?: string | null
          qta_base?: number | null
          qta_omaggio?: number | null
          soglia_fatturato?: number | null
          unita_omaggio?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contratti_clienti_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratti_clienti_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratti_clienti_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      contratti_obbiettivi: {
        Row: {
          contratto_id: string
          created_at: string
          descrizione: string | null
          id: string
          ordine: number
          percentuale_premio: number
          soglia_fatturato: number | null
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contratto_id: string
          created_at?: string
          descrizione?: string | null
          id?: string
          ordine?: number
          percentuale_premio?: number
          soglia_fatturato?: number | null
          tipo?: string
          user_id: string
        }
        Update: {
          contratto_id?: string
          created_at?: string
          descrizione?: string | null
          id?: string
          ordine?: number
          percentuale_premio?: number
          soglia_fatturato?: number | null
          tipo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contratti_obbiettivi_contratto_id_fkey"
            columns: ["contratto_id"]
            isOneToOne: false
            referencedRelation: "contratti_clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_price_history: {
        Row: {
          company_id: string
          created_at: string
          custom_price: number
          customer_id: string
          id: string
          product_id: string
          proposal_id: string | null
          user_id: string
          valid_from: string | null
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          custom_price: number
          customer_id: string
          id?: string
          product_id: string
          proposal_id?: string | null
          user_id: string
          valid_from?: string | null
          valid_until?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          custom_price?: number
          customer_id?: string
          id?: string
          product_id?: string
          proposal_id?: string | null
          user_id?: string
          valid_from?: string | null
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_price_history_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_price_history_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_price_history_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "prodotti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_price_history_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_product_prices: {
        Row: {
          company_id: string
          created_at: string
          custom_price: number
          customer_id: string
          id: string
          note: string | null
          product_id: string
          proposal_id: string | null
          updated_at: string
          user_id: string
          valid_from: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          custom_price: number
          customer_id: string
          id?: string
          note?: string | null
          product_id: string
          proposal_id?: string | null
          updated_at?: string
          user_id: string
          valid_from?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          custom_price?: number
          customer_id?: string
          id?: string
          note?: string | null
          product_id?: string
          proposal_id?: string | null
          updated_at?: string
          user_id?: string
          valid_from?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_product_prices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_product_prices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_product_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "prodotti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_product_prices_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_reports: {
        Row: {
          campioni_consegnati: boolean | null
          created_at: string
          data_report: string
          id: string
          incassi: boolean | null
          ordini_fatti: boolean | null
          problemi: boolean | null
          promo_proposte: boolean | null
          testo_report: string | null
          titolo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          campioni_consegnati?: boolean | null
          created_at?: string
          data_report?: string
          id?: string
          incassi?: boolean | null
          ordini_fatti?: boolean | null
          problemi?: boolean | null
          promo_proposte?: boolean | null
          testo_report?: string | null
          titolo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          campioni_consegnati?: boolean | null
          created_at?: string
          data_report?: string
          id?: string
          incassi?: boolean | null
          ordini_fatti?: boolean | null
          problemi?: boolean | null
          promo_proposte?: boolean | null
          testo_report?: string | null
          titolo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      data_issues: {
        Row: {
          azienda_nome: string | null
          causa: string | null
          causa_verificata: boolean
          cliente_nome: string | null
          controllato_il: string
          created_at: string
          descrizione: string
          differenza: string | null
          fingerprint: string
          gravita: string
          id: string
          link: string | null
          ordine_codice: string | null
          ordine_id: string | null
          periodo: string | null
          stato: string
          tipo: string
          updated_at: string
          user_id: string
          valore_atteso: string | null
          valore_rilevato: string | null
        }
        ComputedFields: never
        Insert: {
          azienda_nome?: string | null
          causa?: string | null
          causa_verificata?: boolean
          cliente_nome?: string | null
          controllato_il?: string
          created_at?: string
          descrizione: string
          differenza?: string | null
          fingerprint: string
          gravita?: string
          id?: string
          link?: string | null
          ordine_codice?: string | null
          ordine_id?: string | null
          periodo?: string | null
          stato?: string
          tipo: string
          updated_at?: string
          user_id: string
          valore_atteso?: string | null
          valore_rilevato?: string | null
        }
        Update: {
          azienda_nome?: string | null
          causa?: string | null
          causa_verificata?: boolean
          cliente_nome?: string | null
          controllato_il?: string
          created_at?: string
          descrizione?: string
          differenza?: string | null
          fingerprint?: string
          gravita?: string
          id?: string
          link?: string | null
          ordine_codice?: string | null
          ordine_id?: string | null
          periodo?: string | null
          stato?: string
          tipo?: string
          updated_at?: string
          user_id?: string
          valore_atteso?: string | null
          valore_rilevato?: string | null
        }
        Relationships: []
      }
      deal_messages: {
        Row: {
          content: string
          created_at: string
          deal_id: string
          id: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          deal_id: string
          id?: string
          type: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          deal_id?: string
          id?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deal_messages_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
        ]
      }
      deals: {
        Row: {
          client_id: string
          company_id: string | null
          created_at: string
          estimated_value: number | null
          goal: string | null
          id: string
          next_action_date: string | null
          next_action_note: string | null
          notes: string | null
          probability: number | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          company_id?: string | null
          created_at?: string
          estimated_value?: number | null
          goal?: string | null
          id?: string
          next_action_date?: string | null
          next_action_note?: string | null
          notes?: string | null
          probability?: number | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          company_id?: string | null
          created_at?: string
          estimated_value?: number | null
          goal?: string | null
          id?: string
          next_action_date?: string | null
          next_action_note?: string | null
          notes?: string | null
          probability?: number | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deals_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deals_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      documenti: {
        Row: {
          association_details: NonNullable<Json>
          association_status: string
          category: string | null
          classificazione_ai: Json | null
          company_id: string | null
          created_at: string
          customer_id: string | null
          data_documento: string | null
          deleted_at: string | null
          dimensione: number | null
          entita: Database["public"]["Enums"]["documento_entita"]
          entita_id: string | null
          errore_elaborazione: string | null
          fiscal_subject_id: string | null
          hash_sha256: string | null
          id: string
          keywords: string[] | null
          mime_type: string | null
          nome_file: string
          note: string | null
          numero_documento: string | null
          onedrive_drive_id: string | null
          onedrive_etag: string | null
          onedrive_item_id: string | null
          onedrive_modified_at: string | null
          onedrive_web_url: string | null
          proposal_id: string | null
          proposal_version: number | null
          reference_year: number | null
          riepilogo: string | null
          stato_elaborazione: string
          storage_path: string
          suggerimenti_ai: Json | null
          sync_origine: string | null
          sync_stato: string
          tags: string[] | null
          testo_estratto: string | null
          tipo: Database["public"]["Enums"]["documento_tipo"]
          titolo: string | null
          updated_at: string
          user_id: string
          valid_from: string | null
          valid_until: string | null
          verificato: boolean
          versione_di: string | null
        }
        ComputedFields: never
        Insert: {
          association_details?: NonNullable<Json>
          association_status?: string
          category?: string | null
          classificazione_ai?: Json | null
          company_id?: string | null
          created_at?: string
          customer_id?: string | null
          data_documento?: string | null
          deleted_at?: string | null
          dimensione?: number | null
          entita?: Database["public"]["Enums"]["documento_entita"]
          entita_id?: string | null
          errore_elaborazione?: string | null
          fiscal_subject_id?: string | null
          hash_sha256?: string | null
          id?: string
          keywords?: string[] | null
          mime_type?: string | null
          nome_file: string
          note?: string | null
          numero_documento?: string | null
          onedrive_drive_id?: string | null
          onedrive_etag?: string | null
          onedrive_item_id?: string | null
          onedrive_modified_at?: string | null
          onedrive_web_url?: string | null
          proposal_id?: string | null
          proposal_version?: number | null
          reference_year?: number | null
          riepilogo?: string | null
          stato_elaborazione?: string
          storage_path: string
          suggerimenti_ai?: Json | null
          sync_origine?: string | null
          sync_stato?: string
          tags?: string[] | null
          testo_estratto?: string | null
          tipo?: Database["public"]["Enums"]["documento_tipo"]
          titolo?: string | null
          updated_at?: string
          user_id: string
          valid_from?: string | null
          valid_until?: string | null
          verificato?: boolean
          versione_di?: string | null
        }
        Update: {
          association_details?: NonNullable<Json>
          association_status?: string
          category?: string | null
          classificazione_ai?: Json | null
          company_id?: string | null
          created_at?: string
          customer_id?: string | null
          data_documento?: string | null
          deleted_at?: string | null
          dimensione?: number | null
          entita?: Database["public"]["Enums"]["documento_entita"]
          entita_id?: string | null
          errore_elaborazione?: string | null
          fiscal_subject_id?: string | null
          hash_sha256?: string | null
          id?: string
          keywords?: string[] | null
          mime_type?: string | null
          nome_file?: string
          note?: string | null
          numero_documento?: string | null
          onedrive_drive_id?: string | null
          onedrive_etag?: string | null
          onedrive_item_id?: string | null
          onedrive_modified_at?: string | null
          onedrive_web_url?: string | null
          proposal_id?: string | null
          proposal_version?: number | null
          reference_year?: number | null
          riepilogo?: string | null
          stato_elaborazione?: string
          storage_path?: string
          suggerimenti_ai?: Json | null
          sync_origine?: string | null
          sync_stato?: string
          tags?: string[] | null
          testo_estratto?: string | null
          tipo?: Database["public"]["Enums"]["documento_tipo"]
          titolo?: string | null
          updated_at?: string
          user_id?: string
          valid_from?: string | null
          valid_until?: string | null
          verificato?: boolean
          versione_di?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documenti_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documenti_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documenti_fiscal_subject_id_fkey"
            columns: ["fiscal_subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documenti_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documenti_versione_di_fkey"
            columns: ["versione_di"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
        ]
      }
      documenti_aziende: {
        Row: {
          azienda_id: string
          created_at: string
          documento_id: string
          id: string
          ruolo: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          created_at?: string
          documento_id: string
          id?: string
          ruolo?: string
        }
        Update: {
          azienda_id?: string
          created_at?: string
          documento_id?: string
          id?: string
          ruolo?: string
        }
        Relationships: [
          {
            foreignKeyName: "documenti_aziende_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documenti_aziende_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
        ]
      }
      email_allegati: {
        Row: {
          content_type: string | null
          created_at: string
          documento_id: string | null
          email_id: string
          errore_testo: string | null
          file_name: string
          file_size: number | null
          id: string
          parsed_data: Json | null
          stato: string
          storage_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_type?: string | null
          created_at?: string
          documento_id?: string | null
          email_id: string
          errore_testo?: string | null
          file_name: string
          file_size?: number | null
          id?: string
          parsed_data?: Json | null
          stato?: string
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          content_type?: string | null
          created_at?: string
          documento_id?: string | null
          email_id?: string
          errore_testo?: string | null
          file_name?: string
          file_size?: number | null
          id?: string
          parsed_data?: Json | null
          stato?: string
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_allegati_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_allegati_email_id_fkey"
            columns: ["email_id"]
            isOneToOne: false
            referencedRelation: "email_ingest"
            referencedColumns: ["id"]
          },
        ]
      }
      email_ingest: {
        Row: {
          body_text: string | null
          created_at: string
          errore_testo: string | null
          from_email: string | null
          from_name: string | null
          id: string
          match_motivo: string | null
          match_score: number | null
          message_id: string
          ordine_id: string | null
          received_at: string
          stato: string
          subject: string | null
          to_email: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body_text?: string | null
          created_at?: string
          errore_testo?: string | null
          from_email?: string | null
          from_name?: string | null
          id?: string
          match_motivo?: string | null
          match_score?: number | null
          message_id: string
          ordine_id?: string | null
          received_at?: string
          stato?: string
          subject?: string | null
          to_email?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          body_text?: string | null
          created_at?: string
          errore_testo?: string | null
          from_email?: string | null
          from_name?: string | null
          id?: string
          match_motivo?: string | null
          match_score?: number | null
          message_id?: string
          ordine_id?: string | null
          received_at?: string
          stato?: string
          subject?: string | null
          to_email?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_ingest_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_ingest_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      error_log: {
        Row: {
          created_at: string
          details: Json | null
          id: string
          level: string
          message: string
          route: string | null
          source: string | null
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: Json | null
          id?: string
          level?: string
          message: string
          route?: string | null
          source?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          details?: Json | null
          id?: string
          level?: string
          message?: string
          route?: string | null
          source?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      estratti_provvigioni: {
        Row: {
          anno: number
          azienda_id: string | null
          created_at: string
          data_documento: string | null
          data_pagamento: string | null
          file_hash: string | null
          file_name: string | null
          file_path: string | null
          id: string
          note: string | null
          num_righe: number | null
          raw_extraction: Json | null
          stato: string
          tipo_documento: string
          totale_dichiarato: number | null
          trimestre: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anno: number
          azienda_id?: string | null
          created_at?: string
          data_documento?: string | null
          data_pagamento?: string | null
          file_hash?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          note?: string | null
          num_righe?: number | null
          raw_extraction?: Json | null
          stato?: string
          tipo_documento?: string
          totale_dichiarato?: number | null
          trimestre: number
          updated_at?: string
          user_id: string
        }
        Update: {
          anno?: number
          azienda_id?: string | null
          created_at?: string
          data_documento?: string | null
          data_pagamento?: string | null
          file_hash?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          note?: string | null
          num_righe?: number | null
          raw_extraction?: Json | null
          stato?: string
          tipo_documento?: string
          totale_dichiarato?: number | null
          trimestre?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "estratti_provvigioni_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      estratti_provvigioni_regole_cliente: {
        Row: {
          azienda_id: string | null
          cliente_id: string | null
          codice_pdf: string | null
          created_at: string
          id: string
          nome_pdf: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          cliente_id?: string | null
          codice_pdf?: string | null
          created_at?: string
          id?: string
          nome_pdf: string
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          cliente_id?: string | null
          codice_pdf?: string | null
          created_at?: string
          id?: string
          nome_pdf?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "estratti_provvigioni_regole_cliente_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estratti_provvigioni_regole_cliente_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      estratti_provvigioni_righe: {
        Row: {
          aliquota: number | null
          anomalia_note: string | null
          anomalia_stato: string | null
          azione_consigliata: string | null
          cliente_codice: string | null
          cliente_id: string | null
          cliente_nome: string | null
          correzioni: Json | null
          created_at: string
          crm_only: boolean
          cross_estratto_candidates: Json | null
          data_riga: string | null
          descrizione: string | null
          esito_economico: string | null
          estratto_id: string
          id: string
          imponibile: number | null
          match_candidates: Json | null
          match_score: number | null
          match_status: string
          motivo: string | null
          note: string | null
          numero_fattura: string | null
          numero_ordine: string | null
          ordine_id: string | null
          ordine_snapshot: Json | null
          pagamento_target_id: string | null
          pagamento_target_type: string | null
          pagata: boolean
          pagata_at: string | null
          pagata_importo: number | null
          provvigione: number | null
          provvigione_attesa: number | null
          riconciliazione_pagamento_id: string | null
          score_breakdown: Json | null
          stato_verifica: string | null
          tipo_movimento: string | null
          updated_at: string
          user_id: string
          verificata: boolean
          verificata_at: string | null
          verificata_by: string | null
          verificata_note: string | null
        }
        ComputedFields: never
        Insert: {
          aliquota?: number | null
          anomalia_note?: string | null
          anomalia_stato?: string | null
          azione_consigliata?: string | null
          cliente_codice?: string | null
          cliente_id?: string | null
          cliente_nome?: string | null
          correzioni?: Json | null
          created_at?: string
          crm_only?: boolean
          cross_estratto_candidates?: Json | null
          data_riga?: string | null
          descrizione?: string | null
          esito_economico?: string | null
          estratto_id: string
          id?: string
          imponibile?: number | null
          match_candidates?: Json | null
          match_score?: number | null
          match_status?: string
          motivo?: string | null
          note?: string | null
          numero_fattura?: string | null
          numero_ordine?: string | null
          ordine_id?: string | null
          ordine_snapshot?: Json | null
          pagamento_target_id?: string | null
          pagamento_target_type?: string | null
          pagata?: boolean
          pagata_at?: string | null
          pagata_importo?: number | null
          provvigione?: number | null
          provvigione_attesa?: number | null
          riconciliazione_pagamento_id?: string | null
          score_breakdown?: Json | null
          stato_verifica?: string | null
          tipo_movimento?: string | null
          updated_at?: string
          user_id: string
          verificata?: boolean
          verificata_at?: string | null
          verificata_by?: string | null
          verificata_note?: string | null
        }
        Update: {
          aliquota?: number | null
          anomalia_note?: string | null
          anomalia_stato?: string | null
          azione_consigliata?: string | null
          cliente_codice?: string | null
          cliente_id?: string | null
          cliente_nome?: string | null
          correzioni?: Json | null
          created_at?: string
          crm_only?: boolean
          cross_estratto_candidates?: Json | null
          data_riga?: string | null
          descrizione?: string | null
          esito_economico?: string | null
          estratto_id?: string
          id?: string
          imponibile?: number | null
          match_candidates?: Json | null
          match_score?: number | null
          match_status?: string
          motivo?: string | null
          note?: string | null
          numero_fattura?: string | null
          numero_ordine?: string | null
          ordine_id?: string | null
          ordine_snapshot?: Json | null
          pagamento_target_id?: string | null
          pagamento_target_type?: string | null
          pagata?: boolean
          pagata_at?: string | null
          pagata_importo?: number | null
          provvigione?: number | null
          provvigione_attesa?: number | null
          riconciliazione_pagamento_id?: string | null
          score_breakdown?: Json | null
          stato_verifica?: string | null
          tipo_movimento?: string | null
          updated_at?: string
          user_id?: string
          verificata?: boolean
          verificata_at?: string | null
          verificata_by?: string | null
          verificata_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estratti_provvigioni_righe_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estratti_provvigioni_righe_estratto_id_fkey"
            columns: ["estratto_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estratti_provvigioni_righe_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estratti_provvigioni_righe_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estratti_provvigioni_righe_riconciliazione_pagamento_id_fkey"
            columns: ["riconciliazione_pagamento_id"]
            isOneToOne: false
            referencedRelation: "riconciliazioni_pagamenti"
            referencedColumns: ["id"]
          },
        ]
      }
      eventi: {
        Row: {
          cliente_id: string | null
          created_at: string | null
          data: string
          descrizione: string | null
          id: string
          luogo: string | null
          orario_fine: string | null
          orario_inizio: string | null
          tipo: Database["public"]["Enums"]["event_type"] | null
          titolo: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string | null
          created_at?: string | null
          data: string
          descrizione?: string | null
          id?: string
          luogo?: string | null
          orario_fine?: string | null
          orario_inizio?: string | null
          tipo?: Database["public"]["Enums"]["event_type"] | null
          titolo: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          cliente_id?: string | null
          created_at?: string | null
          data?: string
          descrizione?: string | null
          id?: string
          luogo?: string | null
          orario_fine?: string | null
          orario_inizio?: string | null
          tipo?: Database["public"]["Enums"]["event_type"] | null
          titolo?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eventi_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_entries: {
        Row: {
          amount: number
          compensation: number
          created_at: string
          deductible: boolean
          deduction_percent: number
          document_field: string | null
          document_id: string | null
          document_page: number | null
          due_on: string | null
          id: string
          kind: string
          nature: string
          notes: string | null
          paid_on: string | null
          subject_id: string
          user_id: string
          verification: string
          year: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          compensation?: number
          created_at?: string
          deductible?: boolean
          deduction_percent?: number
          document_field?: string | null
          document_id?: string | null
          document_page?: number | null
          due_on?: string | null
          id?: string
          kind: string
          nature?: string
          notes?: string | null
          paid_on?: string | null
          subject_id: string
          user_id?: string
          verification?: string
          year: number
        }
        Update: {
          amount?: number
          compensation?: number
          created_at?: string
          deductible?: boolean
          deduction_percent?: number
          document_field?: string | null
          document_id?: string | null
          document_page?: number | null
          due_on?: string | null
          id?: string
          kind?: string
          nature?: string
          notes?: string | null
          paid_on?: string | null
          subject_id?: string
          user_id?: string
          verification?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_entries_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_entries_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_mandates: {
        Row: {
          agency_type: string
          company_id: string
          created_at: string
          document_id: string | null
          id: string
          relationship_key: string
          subject_id: string
          user_id: string
          valid_from: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          agency_type?: string
          company_id: string
          created_at?: string
          document_id?: string | null
          id?: string
          relationship_key?: string
          subject_id: string
          user_id?: string
          valid_from: string
          valid_until?: string | null
        }
        Update: {
          agency_type?: string
          company_id?: string
          created_at?: string
          document_id?: string | null
          id?: string
          relationship_key?: string
          subject_id?: string
          user_id?: string
          valid_from?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_mandates_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_mandates_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_mandates_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_profiles: {
        Row: {
          declaration_reference: Json | null
          id: string
          settings: NonNullable<Json>
          subject_id: string
          user_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          declaration_reference?: Json | null
          id?: string
          settings?: NonNullable<Json>
          subject_id: string
          user_id?: string
          year: number
        }
        Update: {
          declaration_reference?: Json | null
          id?: string
          settings?: NonNullable<Json>
          subject_id?: string
          user_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_profiles_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_subjects: {
        Row: {
          created_at: string
          id: string
          legal_type: string
          name: string
          subject_key: string
          tax_code: string | null
          user_id: string
          vat_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          legal_type?: string
          name: string
          subject_key: string
          tax_code?: string | null
          user_id?: string
          vat_number?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          legal_type?: string
          name?: string
          subject_key?: string
          tax_code?: string | null
          user_id?: string
          vat_number?: string | null
        }
        Relationships: []
      }
      follow_up_regole: {
        Row: {
          attivo: boolean
          created_at: string
          giorni: number
          id: string
          nome: string
          template: string | null
          trigger_tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attivo?: boolean
          created_at?: string
          giorni?: number
          id?: string
          nome: string
          template?: string | null
          trigger_tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attivo?: boolean
          created_at?: string
          giorni?: number
          id?: string
          nome?: string
          template?: string | null
          trigger_tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      giri_visita: {
        Row: {
          created_at: string
          data: string
          id: string
          nome: string | null
          note: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          id?: string
          nome?: string | null
          note?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: string
          id?: string
          nome?: string | null
          note?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      increase_actions: {
        Row: {
          client_id: string
          created_at: string
          deal_id: string | null
          id: string
          outcome_note: string | null
          planned_contact_date: string | null
          price_increase_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          deal_id?: string | null
          id?: string
          outcome_note?: string | null
          planned_contact_date?: string | null
          price_increase_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          deal_id?: string | null
          id?: string
          outcome_note?: string | null
          planned_contact_date?: string | null
          price_increase_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "increase_actions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "increase_actions_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "increase_actions_price_increase_id_fkey"
            columns: ["price_increase_id"]
            isOneToOne: false
            referencedRelation: "price_increases"
            referencedColumns: ["id"]
          },
        ]
      }
      login_attempts: {
        Row: {
          created_at: string
          id: string
          ip: string | null
          success: boolean
          username_norm: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ip?: string | null
          success?: boolean
          username_norm: string
        }
        Update: {
          created_at?: string
          id?: string
          ip?: string | null
          success?: boolean
          username_norm?: string
        }
        Relationships: []
      }
      movimenti_provvigione: {
        Row: {
          anno: number | null
          azienda_id: string | null
          created_at: string
          data_pagamento: string | null
          descrizione: string | null
          estratto_id: string | null
          estratto_riga_id: string | null
          fiscal_data: NonNullable<Json>
          fiscal_mandate_id: string | null
          fiscal_subject_id: string | null
          id: string
          importo: number
          metodo_pagamento: string | null
          note: string | null
          riconciliazione_id: string | null
          riferimento_pagamento: string | null
          stato: string
          tipo: string
          trimestre: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anno?: number | null
          azienda_id?: string | null
          created_at?: string
          data_pagamento?: string | null
          descrizione?: string | null
          estratto_id?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: NonNullable<Json>
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string
          importo?: number
          metodo_pagamento?: string | null
          note?: string | null
          riconciliazione_id?: string | null
          riferimento_pagamento?: string | null
          stato?: string
          tipo?: string
          trimestre?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          anno?: number | null
          azienda_id?: string | null
          created_at?: string
          data_pagamento?: string | null
          descrizione?: string | null
          estratto_id?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: NonNullable<Json>
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string
          importo?: number
          metodo_pagamento?: string | null
          note?: string | null
          riconciliazione_id?: string | null
          riferimento_pagamento?: string | null
          stato?: string
          tipo?: string
          trimestre?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "movimenti_provvigione_estratto_id_fkey"
            columns: ["estratto_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimenti_provvigione_estratto_riga_id_fkey"
            columns: ["estratto_riga_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni_righe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimenti_provvigione_fiscal_mandate_id_fkey"
            columns: ["fiscal_mandate_id"]
            isOneToOne: false
            referencedRelation: "fiscal_mandates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimenti_provvigione_fiscal_subject_id_fkey"
            columns: ["fiscal_subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          azienda_id: string | null
          categoria: string
          checklist: NonNullable<Json>
          cliente_id: string | null
          colore: string | null
          completata: boolean
          contenuto: string | null
          created_at: string
          data_promemoria: string | null
          deleted_at: string | null
          id: string
          pinned: boolean
          priorita: string
          titolo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          categoria?: string
          checklist?: NonNullable<Json>
          cliente_id?: string | null
          colore?: string | null
          completata?: boolean
          contenuto?: string | null
          created_at?: string
          data_promemoria?: string | null
          deleted_at?: string | null
          id?: string
          pinned?: boolean
          priorita?: string
          titolo?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          categoria?: string
          checklist?: NonNullable<Json>
          cliente_id?: string | null
          colore?: string | null
          completata?: boolean
          contenuto?: string | null
          created_at?: string
          data_promemoria?: string | null
          deleted_at?: string | null
          id?: string
          pinned?: boolean
          priorita?: string
          titolo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifiche: {
        Row: {
          azienda_id: string | null
          azienda_nome: string | null
          categoria: string
          cliente_id: string | null
          cliente_nome: string | null
          created_at: string
          event_key: string
          id: string
          importo: number | null
          link: string | null
          metadata: NonNullable<Json>
          ordine_id: string | null
          push_mode: string
          read_at: string | null
          recipient_id: string
          testo: string
          titolo: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          azienda_nome?: string | null
          categoria: string
          cliente_id?: string | null
          cliente_nome?: string | null
          created_at?: string
          event_key: string
          id?: string
          importo?: number | null
          link?: string | null
          metadata?: NonNullable<Json>
          ordine_id?: string | null
          push_mode?: string
          read_at?: string | null
          recipient_id: string
          testo: string
          titolo: string
        }
        Update: {
          azienda_id?: string | null
          azienda_nome?: string | null
          categoria?: string
          cliente_id?: string | null
          cliente_nome?: string | null
          created_at?: string
          event_key?: string
          id?: string
          importo?: number | null
          link?: string | null
          metadata?: NonNullable<Json>
          ordine_id?: string | null
          push_mode?: string
          read_at?: string | null
          recipient_id?: string
          testo?: string
          titolo?: string
        }
        Relationships: []
      }
      notifiche_consegne: {
        Row: {
          accepted_at: string | null
          attempts: number
          clicked_at: string | null
          created_at: string
          dispositivo_id: string
          error: string | null
          http_status: number | null
          id: string
          next_attempt_at: string
          notifica_id: string
          receipt_token: string
          received_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          attempts?: number
          clicked_at?: string | null
          created_at?: string
          dispositivo_id: string
          error?: string | null
          http_status?: number | null
          id?: string
          next_attempt_at?: string
          notifica_id: string
          receipt_token?: string
          received_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          attempts?: number
          clicked_at?: string | null
          created_at?: string
          dispositivo_id?: string
          error?: string | null
          http_status?: number | null
          id?: string
          next_attempt_at?: string
          notifica_id?: string
          receipt_token?: string
          received_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifiche_consegne_dispositivo_id_fkey"
            columns: ["dispositivo_id"]
            isOneToOne: false
            referencedRelation: "push_dispositivi"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifiche_consegne_notifica_id_fkey"
            columns: ["notifica_id"]
            isOneToOne: false
            referencedRelation: "notifiche"
            referencedColumns: ["id"]
          },
        ]
      }
      notifiche_preferenze: {
        Row: {
          categoria: string
          enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          categoria: string
          enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          categoria?: string
          enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifiche_sistema_log: {
        Row: {
          details: NonNullable<Json>
          error: string | null
          finished_at: string | null
          id: string
          job: string
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          details?: NonNullable<Json>
          error?: string | null
          finished_at?: string | null
          id?: string
          job: string
          started_at?: string
          status: string
        }
        Update: {
          details?: NonNullable<Json>
          error?: string | null
          finished_at?: string | null
          id?: string
          job?: string
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      omaggi_erogati: {
        Row: {
          cliente_id: string
          contratto_id: string | null
          created_at: string
          data_erogazione: string
          id: string
          note: string | null
          ordine_id: string | null
          ordine_riga_id: string | null
          prodotto_id: string
          promo_id: string | null
          quantita: number
          unita: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          contratto_id?: string | null
          created_at?: string
          data_erogazione?: string
          id?: string
          note?: string | null
          ordine_id?: string | null
          ordine_riga_id?: string | null
          prodotto_id: string
          promo_id?: string | null
          quantita?: number
          unita?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cliente_id?: string
          contratto_id?: string | null
          created_at?: string
          data_erogazione?: string
          id?: string
          note?: string | null
          ordine_id?: string | null
          ordine_riga_id?: string | null
          prodotto_id?: string
          promo_id?: string | null
          quantita?: number
          unita?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      onedrive_access: {
        Row: {
          ai_enabled: boolean
          can_write: boolean
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_enabled?: boolean
          can_write?: boolean
          created_at?: string
          user_id: string
        }
        Update: {
          ai_enabled?: boolean
          can_write?: boolean
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      onedrive_dismissione: {
        Row: {
          creato_at: string
          id: number
          rif: string
          tipo: string
          valore: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          creato_at?: string
          id?: number
          rif: string
          tipo: string
          valore: NonNullable<Json>
        }
        Update: {
          creato_at?: string
          id?: number
          rif?: string
          tipo?: string
          valore?: NonNullable<Json>
        }
        Relationships: []
      }
      onedrive_items: {
        Row: {
          deleted: boolean
          documento_id: string | null
          drive_id: string
          etag: string | null
          id: string
          is_folder: boolean
          item_id: string
          mime_type: string | null
          modified_at: string | null
          name: string
          parent_id: string | null
          size: number
          updated_at: string
          user_id: string
          web_url: string | null
        }
        ComputedFields: never
        Insert: {
          deleted?: boolean
          documento_id?: string | null
          drive_id: string
          etag?: string | null
          id?: string
          is_folder?: boolean
          item_id: string
          mime_type?: string | null
          modified_at?: string | null
          name: string
          parent_id?: string | null
          size?: number
          updated_at?: string
          user_id: string
          web_url?: string | null
        }
        Update: {
          deleted?: boolean
          documento_id?: string | null
          drive_id?: string
          etag?: string | null
          id?: string
          is_folder?: boolean
          item_id?: string
          mime_type?: string | null
          modified_at?: string | null
          name?: string
          parent_id?: string | null
          size?: number
          updated_at?: string
          user_id?: string
          web_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onedrive_items_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
        ]
      }
      onedrive_jobs: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          id: string
          idempotency_key: string
          item_id: string | null
          next_attempt_at: string
          operation: string
          payload: NonNullable<Json>
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          idempotency_key: string
          item_id?: string | null
          next_attempt_at?: string
          operation: string
          payload?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          idempotency_key?: string
          item_id?: string | null
          next_attempt_at?: string
          operation?: string
          payload?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      onedrive_sync_eventi: {
        Row: {
          created_at: string
          dettagli: Json | null
          documento_id: string | null
          errore: string | null
          id: string
          origine: string
          stato: string
          tentativi: number
          tipo_evento: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dettagli?: Json | null
          documento_id?: string | null
          errore?: string | null
          id?: string
          origine?: string
          stato?: string
          tentativi?: number
          tipo_evento: string
          user_id: string
        }
        Update: {
          created_at?: string
          dettagli?: Json | null
          documento_id?: string | null
          errore?: string | null
          id?: string
          origine?: string
          stato?: string
          tentativi?: number
          tipo_evento?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "onedrive_sync_eventi_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
        ]
      }
      onedrive_sync_state: {
        Row: {
          account_email: string | null
          ai_paused_reason: string | null
          created_at: string
          cursor_next: string | null
          delta_token: string | null
          documenti_sincronizzati: number
          drive_id: string | null
          drive_name: string | null
          id: string
          lease_until: string | null
          root_folder_id: string | null
          root_folder_path: string | null
          scan_error: string | null
          scan_pages: number
          scan_status: string
          stato: string
          subscription_expires_at: string | null
          subscription_id: string | null
          ultima_sync_at: string | null
          ultimo_esito: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_email?: string | null
          ai_paused_reason?: string | null
          created_at?: string
          cursor_next?: string | null
          delta_token?: string | null
          documenti_sincronizzati?: number
          drive_id?: string | null
          drive_name?: string | null
          id?: string
          lease_until?: string | null
          root_folder_id?: string | null
          root_folder_path?: string | null
          scan_error?: string | null
          scan_pages?: number
          scan_status?: string
          stato?: string
          subscription_expires_at?: string | null
          subscription_id?: string | null
          ultima_sync_at?: string | null
          ultimo_esito?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_email?: string | null
          ai_paused_reason?: string | null
          created_at?: string
          cursor_next?: string | null
          delta_token?: string | null
          documenti_sincronizzati?: number
          drive_id?: string | null
          drive_name?: string | null
          id?: string
          lease_until?: string | null
          root_folder_id?: string | null
          root_folder_path?: string | null
          scan_error?: string | null
          scan_pages?: number
          scan_status?: string
          stato?: string
          subscription_expires_at?: string | null
          subscription_id?: string | null
          ultima_sync_at?: string | null
          ultimo_esito?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      onedrive_worker_keys: {
        Row: {
          created_at: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          token?: string
          user_id: string
        }
        Update: {
          created_at?: string
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      order_email_sends: {
        Row: {
          body: string
          cc_addresses: string[]
          created_at: string
          error_message: string | null
          failed_recipients: string[]
          id: string
          order_version: string
          ordine_id: string
          pdf_filename: string
          pdf_path: string
          provider_message_id: string | null
          reply_to: string
          sender_email: string | null
          sender_name: string
          sent_at: string | null
          sent_by: string | null
          status: string
          subject: string
          to_addresses: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          cc_addresses?: string[]
          created_at?: string
          error_message?: string | null
          failed_recipients?: string[]
          id: string
          order_version: string
          ordine_id: string
          pdf_filename: string
          pdf_path: string
          provider_message_id?: string | null
          reply_to?: string
          sender_email?: string | null
          sender_name?: string
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          subject: string
          to_addresses: string[]
          user_id: string
        }
        Update: {
          body?: string
          cc_addresses?: string[]
          created_at?: string
          error_message?: string | null
          failed_recipients?: string[]
          id?: string
          order_version?: string
          ordine_id?: string
          pdf_filename?: string
          pdf_path?: string
          provider_message_id?: string | null
          reply_to?: string
          sender_email?: string | null
          sender_name?: string
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          subject?: string
          to_addresses?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_email_sends_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_email_sends_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      ordini: {
        Row: {
          aliquota_prevista: number | null
          anno_pagamento: number | null
          azienda_id: string | null
          cliente_id: string | null
          codice: string | null
          condizione_applicata_id: string | null
          condizioni_commerciali: string | null
          created_at: string | null
          created_by: string | null
          data_conferma: string | null
          data_consegna_effettiva: string | null
          data_consegna_prevista: string | null
          data_incasso_provvigione: string | null
          data_ordine: string | null
          deleted_at: string | null
          destinazione_consegna: string | null
          estratto_riga_id: string | null
          fiscal_data: NonNullable<Json>
          fiscal_mandate_id: string | null
          fiscal_subject_id: string | null
          id: string
          importo_provvigione_pagata: number
          metodo_pagamento_provvigione: string | null
          note: string | null
          note_consegna: string | null
          note_provvigione: string | null
          problema_consegna: string | null
          prodotti: number | null
          provvigione_pagata: boolean
          provvigione_prevista: number | null
          provvigione_riconosciuta: number | null
          provvigione_stato: string
          riconciliazione_pagamento_id: string | null
          riferimento_pagamento_provvigione: string | null
          righe_stralcio: number
          sconto: number | null
          sconto_merce: number | null
          stand_by_data_inizio: string | null
          stand_by_data_prevista: string | null
          stand_by_motivo: string | null
          stand_by_note: string | null
          stand_by_prodotto_bloccato: string | null
          stato_consegna: string
          stato_provvigione: string
          status: Database["public"]["Enums"]["order_status"] | null
          tipo_pagamento: string | null
          totale: number | null
          trimestre_pagamento: number | null
          updated_at: string | null
          updated_by: string | null
          user_id: string
          verificato_conferma: boolean
          verificato_conferma_at: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          aliquota_prevista?: number | null
          anno_pagamento?: number | null
          azienda_id?: string | null
          cliente_id?: string | null
          codice?: string | null
          condizione_applicata_id?: string | null
          condizioni_commerciali?: string | null
          created_at?: string | null
          created_by?: string | null
          data_conferma?: string | null
          data_consegna_effettiva?: string | null
          data_consegna_prevista?: string | null
          data_incasso_provvigione?: string | null
          data_ordine?: string | null
          deleted_at?: string | null
          destinazione_consegna?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: NonNullable<Json>
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string
          importo_provvigione_pagata?: number
          metodo_pagamento_provvigione?: string | null
          note?: string | null
          note_consegna?: string | null
          note_provvigione?: string | null
          problema_consegna?: string | null
          prodotti?: number | null
          provvigione_pagata?: boolean
          provvigione_prevista?: number | null
          provvigione_riconosciuta?: number | null
          provvigione_stato?: string
          riconciliazione_pagamento_id?: string | null
          riferimento_pagamento_provvigione?: string | null
          righe_stralcio?: number
          sconto?: number | null
          sconto_merce?: number | null
          stand_by_data_inizio?: string | null
          stand_by_data_prevista?: string | null
          stand_by_motivo?: string | null
          stand_by_note?: string | null
          stand_by_prodotto_bloccato?: string | null
          stato_consegna?: string
          stato_provvigione?: string
          status?: Database["public"]["Enums"]["order_status"] | null
          tipo_pagamento?: string | null
          totale?: number | null
          trimestre_pagamento?: number | null
          updated_at?: string | null
          updated_by?: string | null
          user_id: string
          verificato_conferma?: boolean
          verificato_conferma_at?: string | null
          version?: number
        }
        Update: {
          aliquota_prevista?: number | null
          anno_pagamento?: number | null
          azienda_id?: string | null
          cliente_id?: string | null
          codice?: string | null
          condizione_applicata_id?: string | null
          condizioni_commerciali?: string | null
          created_at?: string | null
          created_by?: string | null
          data_conferma?: string | null
          data_consegna_effettiva?: string | null
          data_consegna_prevista?: string | null
          data_incasso_provvigione?: string | null
          data_ordine?: string | null
          deleted_at?: string | null
          destinazione_consegna?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: NonNullable<Json>
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string
          importo_provvigione_pagata?: number
          metodo_pagamento_provvigione?: string | null
          note?: string | null
          note_consegna?: string | null
          note_provvigione?: string | null
          problema_consegna?: string | null
          prodotti?: number | null
          provvigione_pagata?: boolean
          provvigione_prevista?: number | null
          provvigione_riconosciuta?: number | null
          provvigione_stato?: string
          riconciliazione_pagamento_id?: string | null
          riferimento_pagamento_provvigione?: string | null
          righe_stralcio?: number
          sconto?: number | null
          sconto_merce?: number | null
          stand_by_data_inizio?: string | null
          stand_by_data_prevista?: string | null
          stand_by_motivo?: string | null
          stand_by_note?: string | null
          stand_by_prodotto_bloccato?: string | null
          stato_consegna?: string
          stato_provvigione?: string
          status?: Database["public"]["Enums"]["order_status"] | null
          tipo_pagamento?: string | null
          totale?: number | null
          trimestre_pagamento?: number | null
          updated_at?: string | null
          updated_by?: string | null
          user_id?: string
          verificato_conferma?: boolean
          verificato_conferma_at?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ordini_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_condizione_applicata_id_fkey"
            columns: ["condizione_applicata_id"]
            isOneToOne: false
            referencedRelation: "provvigioni_condizioni"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_estratto_riga_id_fkey"
            columns: ["estratto_riga_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni_righe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_fiscal_mandate_id_fkey"
            columns: ["fiscal_mandate_id"]
            isOneToOne: false
            referencedRelation: "fiscal_mandates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_fiscal_subject_id_fkey"
            columns: ["fiscal_subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_riconciliazione_pagamento_id_fkey"
            columns: ["riconciliazione_pagamento_id"]
            isOneToOne: false
            referencedRelation: "riconciliazioni_pagamenti"
            referencedColumns: ["id"]
          },
        ]
      }
      ordini_bozze: {
        Row: {
          azienda_id: string | null
          cliente_id: string | null
          created_at: string
          created_by: string | null
          id: string
          payload: NonNullable<Json>
          righe_count: number
          totale: number
          updated_at: string
          updated_by: string | null
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          payload?: NonNullable<Json>
          righe_count?: number
          totale?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          version?: number
        }
        Update: {
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          payload?: NonNullable<Json>
          righe_count?: number
          totale?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      ordini_conferme: {
        Row: {
          created_at: string
          documento_id: string | null
          esito: NonNullable<Json>
          fonte: string
          id: string
          nome_sorgente: string | null
          note: string | null
          ordine_id: string
          righe_diff: number
          righe_extra: number
          righe_mancanti: number
          righe_ok: number
          score: number
          updated_at: string
          user_id: string
          verificato_manualmente: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          documento_id?: string | null
          esito: NonNullable<Json>
          fonte?: string
          id?: string
          nome_sorgente?: string | null
          note?: string | null
          ordine_id: string
          righe_diff?: number
          righe_extra?: number
          righe_mancanti?: number
          righe_ok?: number
          score?: number
          updated_at?: string
          user_id: string
          verificato_manualmente?: boolean
        }
        Update: {
          created_at?: string
          documento_id?: string | null
          esito?: NonNullable<Json>
          fonte?: string
          id?: string
          nome_sorgente?: string | null
          note?: string | null
          ordine_id?: string
          righe_diff?: number
          righe_extra?: number
          righe_mancanti?: number
          righe_ok?: number
          score?: number
          updated_at?: string
          user_id?: string
          verificato_manualmente?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ordini_conferme_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_conferme_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_conferme_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      ordini_modifiche: {
        Row: {
          azienda_dopo: string | null
          azienda_prima: string | null
          cliente_dopo: string | null
          cliente_prima: string | null
          created_at: string
          op_id: string
          ordine_id: string
          righe_aggiornate: number
          righe_nuove: number
          righe_rimosse: number
          user_id: string
          versione_dopo: number | null
          versione_prima: number | null
        }
        ComputedFields: never
        Insert: {
          azienda_dopo?: string | null
          azienda_prima?: string | null
          cliente_dopo?: string | null
          cliente_prima?: string | null
          created_at?: string
          op_id: string
          ordine_id: string
          righe_aggiornate?: number
          righe_nuove?: number
          righe_rimosse?: number
          user_id?: string
          versione_dopo?: number | null
          versione_prima?: number | null
        }
        Update: {
          azienda_dopo?: string | null
          azienda_prima?: string | null
          cliente_dopo?: string | null
          cliente_prima?: string | null
          created_at?: string
          op_id?: string
          ordine_id?: string
          righe_aggiornate?: number
          righe_nuove?: number
          righe_rimosse?: number
          user_id?: string
          versione_dopo?: number | null
          versione_prima?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ordini_modifiche_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_modifiche_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      ordini_righe: {
        Row: {
          accisa_pezzo: number | null
          created_at: string
          id: string
          is_omaggio: boolean
          ordine_id: string
          pezzi_per_cartone: number | null
          pezzi_sfusi: number
          prezzo_unitario: number
          prodotto_id: string
          quantita_cartoni: number
          quantita_pezzi: number
          sc1: number
          sc2: number
          sc3: number
          stralcio: boolean
          stralcio_dal: string | null
          stralcio_note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accisa_pezzo?: number | null
          created_at?: string
          id?: string
          is_omaggio?: boolean
          ordine_id: string
          pezzi_per_cartone?: number | null
          pezzi_sfusi?: number
          prezzo_unitario?: number
          prodotto_id: string
          quantita_cartoni?: number
          quantita_pezzi?: number
          sc1?: number
          sc2?: number
          sc3?: number
          stralcio?: boolean
          stralcio_dal?: string | null
          stralcio_note?: string | null
          user_id: string
        }
        Update: {
          accisa_pezzo?: number | null
          created_at?: string
          id?: string
          is_omaggio?: boolean
          ordine_id?: string
          pezzi_per_cartone?: number | null
          pezzi_sfusi?: number
          prezzo_unitario?: number
          prodotto_id?: string
          quantita_cartoni?: number
          quantita_pezzi?: number
          sc1?: number
          sc2?: number
          sc3?: number
          stralcio?: boolean
          stralcio_dal?: string | null
          stralcio_note?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ordini_righe_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_righe_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_righe_prodotto_id_fkey"
            columns: ["prodotto_id"]
            isOneToOne: false
            referencedRelation: "prodotti"
            referencedColumns: ["id"]
          },
        ]
      }
      pianificazione_settimanale: {
        Row: {
          cliente_id: string | null
          created_at: string
          giorno: number
          id: string
          note: string | null
          ora_prevista: string | null
          ordinamento: number
          settimana: string
          stato: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string | null
          created_at?: string
          giorno: number
          id?: string
          note?: string | null
          ora_prevista?: string | null
          ordinamento?: number
          settimana: string
          stato?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cliente_id?: string | null
          created_at?: string
          giorno?: number
          id?: string
          note?: string | null
          ora_prevista?: string | null
          ordinamento?: number
          settimana?: string
          stato?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pianificazione_settimanale_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      posta_lavoro: {
        Row: {
          anteprima: string | null
          azienda_id: string | null
          casella: string
          categoria: string
          cliente_id: string | null
          conferma_id: string | null
          corpo: string | null
          created_at: string
          dati: NonNullable<Json>
          destinatari: string | null
          errore: string | null
          esito: string | null
          gmail_id: string
          id: string
          letta: boolean
          message_id: string | null
          mittente_email: string | null
          mittente_nome: string | null
          motivo_urgenza: string | null
          oggetto: string | null
          ordine_id: string | null
          ricevuta_at: string
          riepilogo: string | null
          stato: string
          thread_id: string | null
          updated_at: string
          urgente: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anteprima?: string | null
          azienda_id?: string | null
          casella: string
          categoria?: string
          cliente_id?: string | null
          conferma_id?: string | null
          corpo?: string | null
          created_at?: string
          dati?: NonNullable<Json>
          destinatari?: string | null
          errore?: string | null
          esito?: string | null
          gmail_id: string
          id?: string
          letta?: boolean
          message_id?: string | null
          mittente_email?: string | null
          mittente_nome?: string | null
          motivo_urgenza?: string | null
          oggetto?: string | null
          ordine_id?: string | null
          ricevuta_at: string
          riepilogo?: string | null
          stato?: string
          thread_id?: string | null
          updated_at?: string
          urgente?: boolean
          user_id: string
        }
        Update: {
          anteprima?: string | null
          azienda_id?: string | null
          casella?: string
          categoria?: string
          cliente_id?: string | null
          conferma_id?: string | null
          corpo?: string | null
          created_at?: string
          dati?: NonNullable<Json>
          destinatari?: string | null
          errore?: string | null
          esito?: string | null
          gmail_id?: string
          id?: string
          letta?: boolean
          message_id?: string | null
          mittente_email?: string | null
          mittente_nome?: string | null
          motivo_urgenza?: string | null
          oggetto?: string | null
          ordine_id?: string | null
          ricevuta_at?: string
          riepilogo?: string | null
          stato?: string
          thread_id?: string | null
          updated_at?: string
          urgente?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posta_lavoro_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posta_lavoro_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posta_lavoro_conferma_id_fkey"
            columns: ["conferma_id"]
            isOneToOne: false
            referencedRelation: "ordini_conferme"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posta_lavoro_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posta_lavoro_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      posta_lavoro_allegati: {
        Row: {
          created_at: string
          dimensione: number | null
          id: string
          mime_type: string | null
          nome_file: string
          posta_id: string
          saltato_motivo: string | null
          storage_path: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dimensione?: number | null
          id?: string
          mime_type?: string | null
          nome_file: string
          posta_id: string
          saltato_motivo?: string | null
          storage_path?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          dimensione?: number | null
          id?: string
          mime_type?: string | null
          nome_file?: string
          posta_id?: string
          saltato_motivo?: string | null
          storage_path?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posta_lavoro_allegati_posta_id_fkey"
            columns: ["posta_id"]
            isOneToOne: false
            referencedRelation: "posta_lavoro"
            referencedColumns: ["id"]
          },
        ]
      }
      posta_lavoro_stato: {
        Row: {
          casella: string
          riepilogo_inviato_il: string | null
          ultima_ricevuta: string | null
          ultimo_controllo: string | null
          ultimo_errore: string | null
          ultimo_esito: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          casella: string
          riepilogo_inviato_il?: string | null
          ultima_ricevuta?: string | null
          ultimo_controllo?: string | null
          ultimo_errore?: string | null
          ultimo_esito?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          casella?: string
          riepilogo_inviato_il?: string | null
          ultima_ricevuta?: string | null
          ultimo_controllo?: string | null
          ultimo_errore?: string | null
          ultimo_esito?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      price_anomalies_resolved: {
        Row: {
          anomaly_key: string
          azienda_id: string | null
          azione: string
          cliente_id: string | null
          created_at: string
          id: string
          motivo: string | null
          ordine_id: string | null
          prodotto_id: string | null
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anomaly_key: string
          azienda_id?: string | null
          azione: string
          cliente_id?: string | null
          created_at?: string
          id?: string
          motivo?: string | null
          ordine_id?: string | null
          prodotto_id?: string | null
          tipo: string
          user_id: string
        }
        Update: {
          anomaly_key?: string
          azienda_id?: string | null
          azione?: string
          cliente_id?: string | null
          created_at?: string
          id?: string
          motivo?: string | null
          ordine_id?: string | null
          prodotto_id?: string | null
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      price_increases: {
        Row: {
          category: string | null
          company_id: string
          created_at: string
          effective_date: string
          id: string
          increase_type: string
          increase_value: number
          notes: string | null
          product_id: string | null
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          company_id: string
          created_at?: string
          effective_date: string
          id?: string
          increase_type: string
          increase_value: number
          notes?: string | null
          product_id?: string | null
          reason?: string | null
          user_id: string
        }
        Update: {
          category?: string | null
          company_id?: string
          created_at?: string
          effective_date?: string
          id?: string
          increase_type?: string
          increase_value?: number
          notes?: string | null
          product_id?: string | null
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "price_increases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "price_increases_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "prodotti"
            referencedColumns: ["id"]
          },
        ]
      }
      prodotti: {
        Row: {
          accisa_pezzo: number | null
          azienda_id: string
          brand_id: string | null
          cartoni_per_strato: number
          codice: string | null
          costo_acquisto: number
          created_at: string
          deleted_at: string | null
          formato: string | null
          ha_accisa: boolean
          id: string
          immagine_url: string | null
          iva: number | null
          nome: string
          pezzi_per_cartone: number
          prezzo_listino: number
          prezzo_riferimento: string | null
          prezzo_vendita: number | null
          quantita_pezzi: number
          sc1_default: number
          sc2_default: number
          sc3_default: number
          strati: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accisa_pezzo?: number | null
          azienda_id: string
          brand_id?: string | null
          cartoni_per_strato?: number
          codice?: string | null
          costo_acquisto?: number
          created_at?: string
          deleted_at?: string | null
          formato?: string | null
          ha_accisa?: boolean
          id?: string
          immagine_url?: string | null
          iva?: number | null
          nome: string
          pezzi_per_cartone?: number
          prezzo_listino?: number
          prezzo_riferimento?: string | null
          prezzo_vendita?: number | null
          quantita_pezzi?: number
          sc1_default?: number
          sc2_default?: number
          sc3_default?: number
          strati?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          accisa_pezzo?: number | null
          azienda_id?: string
          brand_id?: string | null
          cartoni_per_strato?: number
          codice?: string | null
          costo_acquisto?: number
          created_at?: string
          deleted_at?: string | null
          formato?: string | null
          ha_accisa?: boolean
          id?: string
          immagine_url?: string | null
          iva?: number | null
          nome?: string
          pezzi_per_cartone?: number
          prezzo_listino?: number
          prezzo_riferimento?: string | null
          prezzo_vendita?: number | null
          quantita_pezzi?: number
          sc1_default?: number
          sc2_default?: number
          sc3_default?: number
          strati?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prodotti_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prodotti_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
        ]
      }
      prodotti_merge_log: {
        Row: {
          azienda_id: string | null
          created_at: string
          id: string
          merged_prodotti: NonNullable<Json>
          note: string | null
          primary_prodotto_id: string
          primary_prodotto_nome: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          created_at?: string
          id?: string
          merged_prodotti?: NonNullable<Json>
          note?: string | null
          primary_prodotto_id: string
          primary_prodotto_nome: string
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          created_at?: string
          id?: string
          merged_prodotti?: NonNullable<Json>
          note?: string | null
          primary_prodotto_id?: string
          primary_prodotto_nome?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      product_import_jobs: {
        Row: {
          azienda_id: string
          chunk_status: NonNullable<Json>
          created_at: string
          file_name: string
          id: string
          status: string
          storage_path: string
          total_pages: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          chunk_status?: NonNullable<Json>
          created_at?: string
          file_name: string
          id?: string
          status?: string
          storage_path: string
          total_pages?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string
          chunk_status?: NonNullable<Json>
          created_at?: string
          file_name?: string
          id?: string
          status?: string
          storage_path?: string
          total_pages?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_import_jobs_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      product_import_rows: {
        Row: {
          azienda_id: string
          created_at: string
          data: NonNullable<Json>
          id: string
          imported: boolean
          job_id: string
          page: number | null
          row_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          created_at?: string
          data: NonNullable<Json>
          id?: string
          imported?: boolean
          job_id: string
          page?: number | null
          row_hash: string
          user_id: string
        }
        Update: {
          azienda_id?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          imported?: boolean
          job_id?: string
          page?: number | null
          row_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_import_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "product_import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          email: string | null
          full_name: string | null
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      promemoria: {
        Row: {
          completato: boolean | null
          created_at: string | null
          data: string
          descrizione: string | null
          id: string
          orario: string | null
          priorita: Database["public"]["Enums"]["reminder_priority"] | null
          tipo: Database["public"]["Enums"]["reminder_type"] | null
          titolo: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completato?: boolean | null
          created_at?: string | null
          data: string
          descrizione?: string | null
          id?: string
          orario?: string | null
          priorita?: Database["public"]["Enums"]["reminder_priority"] | null
          tipo?: Database["public"]["Enums"]["reminder_type"] | null
          titolo: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          completato?: boolean | null
          created_at?: string | null
          data?: string
          descrizione?: string | null
          id?: string
          orario?: string | null
          priorita?: Database["public"]["Enums"]["reminder_priority"] | null
          tipo?: Database["public"]["Enums"]["reminder_type"] | null
          titolo?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      promo_clienti: {
        Row: {
          cliente_id: string
          contropartita: string | null
          costo_stimato: number | null
          created_at: string
          cumulabile_arretrati: boolean
          data_concessione: string
          deleted_at: string | null
          descrizione: string | null
          id: string
          note: string | null
          prodotto_nome: string | null
          qta_base: number | null
          qta_omaggio: number | null
          quantita_cartoni: number | null
          quantita_pezzi: number | null
          tipo_promo: string
          unita_omaggio: string
          user_id: string
          valore: number
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          contropartita?: string | null
          costo_stimato?: number | null
          created_at?: string
          cumulabile_arretrati?: boolean
          data_concessione?: string
          deleted_at?: string | null
          descrizione?: string | null
          id?: string
          note?: string | null
          prodotto_nome?: string | null
          qta_base?: number | null
          qta_omaggio?: number | null
          quantita_cartoni?: number | null
          quantita_pezzi?: number | null
          tipo_promo: string
          unita_omaggio?: string
          user_id: string
          valore?: number
        }
        Update: {
          cliente_id?: string
          contropartita?: string | null
          costo_stimato?: number | null
          created_at?: string
          cumulabile_arretrati?: boolean
          data_concessione?: string
          deleted_at?: string | null
          descrizione?: string | null
          id?: string
          note?: string | null
          prodotto_nome?: string | null
          qta_base?: number | null
          qta_omaggio?: number | null
          quantita_cartoni?: number | null
          quantita_pezzi?: number | null
          tipo_promo?: string
          unita_omaggio?: string
          user_id?: string
          valore?: number
        }
        Relationships: [
          {
            foreignKeyName: "promo_clienti_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_acceptances: {
        Row: {
          accepted_on: string
          apply_conditions: boolean
          apply_prices: boolean
          created_at: string
          evidence_document_id: string | null
          id: string
          notes: string | null
          pdf_document_id: string
          proposal_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_on: string
          apply_conditions: boolean
          apply_prices: boolean
          created_at?: string
          evidence_document_id?: string | null
          id?: string
          notes?: string | null
          pdf_document_id: string
          proposal_id: string
          snapshot: NonNullable<Json>
          user_id: string
        }
        Update: {
          accepted_on?: string
          apply_conditions?: boolean
          apply_prices?: boolean
          created_at?: string
          evidence_document_id?: string | null
          id?: string
          notes?: string | null
          pdf_document_id?: string
          proposal_id?: string
          snapshot?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_acceptances_evidence_document_id_fkey"
            columns: ["evidence_document_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_acceptances_pdf_document_id_fkey"
            columns: ["pdf_document_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proposal_acceptances_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: true
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      proposal_removals: {
        Row: {
          proposal_id: string
          removed_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          proposal_id: string
          removed_at?: string
          user_id: string
        }
        Update: {
          proposal_id?: string
          removed_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "proposal_removals_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: true
            referencedRelation: "commercial_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      provvigioni_condizioni: {
        Row: {
          applica_su_resi: boolean
          arrotondamento: string
          azienda_id: string
          calcolo_su: string
          categoria: string | null
          cliente_id: string | null
          created_at: string
          id: string
          note: string | null
          percentuale: number
          priorita: number
          prodotto_id: string | null
          updated_at: string
          user_id: string
          valido_a: string | null
          valido_da: string
        }
        ComputedFields: never
        Insert: {
          applica_su_resi?: boolean
          arrotondamento?: string
          azienda_id: string
          calcolo_su?: string
          categoria?: string | null
          cliente_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          percentuale?: number
          priorita?: number
          prodotto_id?: string | null
          updated_at?: string
          user_id: string
          valido_a?: string | null
          valido_da: string
        }
        Update: {
          applica_su_resi?: boolean
          arrotondamento?: string
          azienda_id?: string
          calcolo_su?: string
          categoria?: string | null
          cliente_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          percentuale?: number
          priorita?: number
          prodotto_id?: string | null
          updated_at?: string
          user_id?: string
          valido_a?: string | null
          valido_da?: string
        }
        Relationships: [
          {
            foreignKeyName: "provvigioni_condizioni_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provvigioni_condizioni_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provvigioni_condizioni_prodotto_id_fkey"
            columns: ["prodotto_id"]
            isOneToOne: false
            referencedRelation: "prodotti"
            referencedColumns: ["id"]
          },
        ]
      }
      provvigioni_premi: {
        Row: {
          attivo: boolean
          azienda_id: string
          condizioni: Json | null
          created_at: string
          id: string
          modalita: string
          nome: string
          note: string | null
          percentuale: number | null
          periodo_a: string | null
          periodo_da: string | null
          scaglioni: Json | null
          tipo: string
          updated_at: string
          user_id: string
          valore: number | null
        }
        ComputedFields: never
        Insert: {
          attivo?: boolean
          azienda_id: string
          condizioni?: Json | null
          created_at?: string
          id?: string
          modalita?: string
          nome: string
          note?: string | null
          percentuale?: number | null
          periodo_a?: string | null
          periodo_da?: string | null
          scaglioni?: Json | null
          tipo: string
          updated_at?: string
          user_id: string
          valore?: number | null
        }
        Update: {
          attivo?: boolean
          azienda_id?: string
          condizioni?: Json | null
          created_at?: string
          id?: string
          modalita?: string
          nome?: string
          note?: string | null
          percentuale?: number | null
          periodo_a?: string | null
          periodo_da?: string | null
          scaglioni?: Json | null
          tipo?: string
          updated_at?: string
          user_id?: string
          valore?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "provvigioni_premi_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
        ]
      }
      push_dispositivi: {
        Row: {
          auth_key: string
          created_at: string
          disabled_reason: string | null
          enabled: boolean
          endpoint: string
          failure_count: number
          id: string
          last_accepted_at: string | null
          last_error: string | null
          last_error_at: string | null
          last_received_at: string | null
          last_seen_at: string | null
          nome: string | null
          p256dh: string
          piattaforma: string | null
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_key: string
          created_at?: string
          disabled_reason?: string | null
          enabled?: boolean
          endpoint: string
          failure_count?: number
          id?: string
          last_accepted_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          last_received_at?: string | null
          last_seen_at?: string | null
          nome?: string | null
          p256dh: string
          piattaforma?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string
          disabled_reason?: string | null
          enabled?: boolean
          endpoint?: string
          failure_count?: number
          id?: string
          last_accepted_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          last_received_at?: string | null
          last_seen_at?: string | null
          nome?: string | null
          p256dh?: string
          piattaforma?: string | null
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      reorder_tracking: {
        Row: {
          azienda_id: string
          cliente_id: string
          created_at: string
          id: string
          media_giorni_riordino: number | null
          numero_ordini: number | null
          penultimo_ordine_data: string | null
          prossimo_riordino_previsto: string | null
          ultimo_ordine_data: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          cliente_id: string
          created_at?: string
          id?: string
          media_giorni_riordino?: number | null
          numero_ordini?: number | null
          penultimo_ordine_data?: string | null
          prossimo_riordino_previsto?: string | null
          ultimo_ordine_data?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string
          cliente_id?: string
          created_at?: string
          id?: string
          media_giorni_riordino?: number | null
          numero_ordini?: number | null
          penultimo_ordine_data?: string | null
          prossimo_riordino_previsto?: string | null
          ultimo_ordine_data?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reorder_tracking_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reorder_tracking_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      report_activities: {
        Row: {
          azienda_id: string | null
          cliente_id: string | null
          created_at: string
          descrizione: string | null
          esito: string | null
          id: string
          prossimo_step: string | null
          report_id: string
          tipo_attivita: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          descrizione?: string | null
          esito?: string | null
          id?: string
          prossimo_step?: string | null
          report_id: string
          tipo_attivita: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          cliente_id?: string | null
          created_at?: string
          descrizione?: string | null
          esito?: string | null
          id?: string
          prossimo_step?: string | null
          report_id?: string
          tipo_attivita?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_activities_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_activities_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_activities_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "daily_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      report_clients: {
        Row: {
          cliente_id: string
          created_at: string
          id: string
          report_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          created_at?: string
          id?: string
          report_id: string
          user_id: string
        }
        Update: {
          cliente_id?: string
          created_at?: string
          id?: string
          report_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_clients_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_clients_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "daily_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      report_orders: {
        Row: {
          created_at: string
          id: string
          ordine_id: string
          report_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ordine_id: string
          report_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ordine_id?: string
          report_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_orders_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_orders_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_orders_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "daily_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      riconciliazioni_allocazioni: {
        Row: {
          confidence: number
          created_at: string
          estratto_riga_id: string
          id: string
          manuale: boolean
          note: string | null
          ordine_id: string
          percentuale: number
          quota_imponibile: number
          quota_provvigione: number
          tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          estratto_riga_id: string
          id?: string
          manuale?: boolean
          note?: string | null
          ordine_id: string
          percentuale?: number
          quota_imponibile?: number
          quota_provvigione?: number
          tipo?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          confidence?: number
          created_at?: string
          estratto_riga_id?: string
          id?: string
          manuale?: boolean
          note?: string | null
          ordine_id?: string
          percentuale?: number
          quota_imponibile?: number
          quota_provvigione?: number
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "riconciliazioni_allocazioni_estratto_riga_id_fkey"
            columns: ["estratto_riga_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni_righe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riconciliazioni_allocazioni_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "riconciliazioni_allocazioni_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      riconciliazioni_pagamenti: {
        Row: {
          created_at: string
          data_pagamento: string
          estratto_id: string
          id: string
          importo_totale: number
          metodo_pagamento: string | null
          note: string | null
          num_righe: number
          riferimento_pagamento: string | null
          righe_ids: Json | null
          snapshot: Json | null
          tipo_pagamento: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_pagamento: string
          estratto_id: string
          id?: string
          importo_totale?: number
          metodo_pagamento?: string | null
          note?: string | null
          num_righe?: number
          riferimento_pagamento?: string | null
          righe_ids?: Json | null
          snapshot?: Json | null
          tipo_pagamento?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data_pagamento?: string
          estratto_id?: string
          id?: string
          importo_totale?: number
          metodo_pagamento?: string | null
          note?: string | null
          num_righe?: number
          riferimento_pagamento?: string | null
          righe_ids?: Json | null
          snapshot?: Json | null
          tipo_pagamento?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "riconciliazioni_pagamenti_estratto_id_fkey"
            columns: ["estratto_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni"
            referencedColumns: ["id"]
          },
        ]
      }
      riordino_impostazioni: {
        Row: {
          owner_id: string
          tolleranza: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          owner_id: string
          tolleranza?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          owner_id?: string
          tolleranza?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      scadenziario_fatture: {
        Row: {
          anno_competenza: number | null
          anno_pagamento: number | null
          azienda_id: string | null
          azienda_nome: string
          cliente_id: string | null
          cliente_nome: string
          created_at: string
          data_fattura: string
          data_incasso: string | null
          data_incasso_provvigione: string | null
          data_scadenza: string
          estratto_id: string | null
          estratto_riga_id: string | null
          fiscal_data: NonNullable<Json>
          fiscal_mandate_id: string | null
          fiscal_subject_id: string | null
          id: string
          importo: number
          importo_provvigione_pagata: number
          metodo_pagamento_provvigione: string | null
          note_pagamento: string | null
          note_provvigione: string | null
          numero_fattura: string
          percentuale_provvigione: number
          provvigione_calcolata: number
          provvigione_incassata: boolean
          riconciliazione_pagamento_id: string | null
          riferimento_pagamento_provvigione: string | null
          stato: string
          stato_provvigione: string
          trimestre_competenza: number | null
          trimestre_pagamento: number | null
          trimestre_provvigione: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anno_competenza?: number | null
          anno_pagamento?: number | null
          azienda_id?: string | null
          azienda_nome: string
          cliente_id?: string | null
          cliente_nome: string
          created_at?: string
          data_fattura: string
          data_incasso?: string | null
          data_incasso_provvigione?: string | null
          data_scadenza: string
          estratto_id?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: NonNullable<Json>
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string
          importo?: number
          importo_provvigione_pagata?: number
          metodo_pagamento_provvigione?: string | null
          note_pagamento?: string | null
          note_provvigione?: string | null
          numero_fattura: string
          percentuale_provvigione?: number
          provvigione_calcolata?: number
          provvigione_incassata?: boolean
          riconciliazione_pagamento_id?: string | null
          riferimento_pagamento_provvigione?: string | null
          stato?: string
          stato_provvigione?: string
          trimestre_competenza?: number | null
          trimestre_pagamento?: number | null
          trimestre_provvigione?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          anno_competenza?: number | null
          anno_pagamento?: number | null
          azienda_id?: string | null
          azienda_nome?: string
          cliente_id?: string | null
          cliente_nome?: string
          created_at?: string
          data_fattura?: string
          data_incasso?: string | null
          data_incasso_provvigione?: string | null
          data_scadenza?: string
          estratto_id?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: NonNullable<Json>
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string
          importo?: number
          importo_provvigione_pagata?: number
          metodo_pagamento_provvigione?: string | null
          note_pagamento?: string | null
          note_provvigione?: string | null
          numero_fattura?: string
          percentuale_provvigione?: number
          provvigione_calcolata?: number
          provvigione_incassata?: boolean
          riconciliazione_pagamento_id?: string | null
          riferimento_pagamento_provvigione?: string | null
          stato?: string
          stato_provvigione?: string
          trimestre_competenza?: number | null
          trimestre_pagamento?: number | null
          trimestre_provvigione?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "scadenziario_fatture_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scadenziario_fatture_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scadenziario_fatture_estratto_id_fkey"
            columns: ["estratto_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scadenziario_fatture_estratto_riga_id_fkey"
            columns: ["estratto_riga_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni_righe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scadenziario_fatture_fiscal_mandate_id_fkey"
            columns: ["fiscal_mandate_id"]
            isOneToOne: false
            referencedRelation: "fiscal_mandates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scadenziario_fatture_fiscal_subject_id_fkey"
            columns: ["fiscal_subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scadenziario_fatture_riconciliazione_pagamento_id_fkey"
            columns: ["riconciliazione_pagamento_id"]
            isOneToOne: false
            referencedRelation: "riconciliazioni_pagamenti"
            referencedColumns: ["id"]
          },
        ]
      }
      segnalazioni: {
        Row: {
          azienda_id: string | null
          causa: string | null
          cliente_id: string | null
          created_at: string
          data_apertura: string
          data_emissione_nc: string | null
          data_risoluzione: string | null
          deleted_at: string | null
          descrizione: string | null
          documento_id: string | null
          id: string
          importo_richiesto: number | null
          importo_riconosciuto: number | null
          meta: Json | null
          numero_nota_credito: string | null
          oggetto: string
          ordine_id: string | null
          priorita: string
          responsabile: string | null
          scadenza: string | null
          soluzione: string | null
          stato: string
          tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id?: string | null
          causa?: string | null
          cliente_id?: string | null
          created_at?: string
          data_apertura?: string
          data_emissione_nc?: string | null
          data_risoluzione?: string | null
          deleted_at?: string | null
          descrizione?: string | null
          documento_id?: string | null
          id?: string
          importo_richiesto?: number | null
          importo_riconosciuto?: number | null
          meta?: Json | null
          numero_nota_credito?: string | null
          oggetto: string
          ordine_id?: string | null
          priorita?: string
          responsabile?: string | null
          scadenza?: string | null
          soluzione?: string | null
          stato?: string
          tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          azienda_id?: string | null
          causa?: string | null
          cliente_id?: string | null
          created_at?: string
          data_apertura?: string
          data_emissione_nc?: string | null
          data_risoluzione?: string | null
          deleted_at?: string | null
          descrizione?: string | null
          documento_id?: string | null
          id?: string
          importo_richiesto?: number | null
          importo_riconosciuto?: number | null
          meta?: Json | null
          numero_nota_credito?: string | null
          oggetto?: string
          ordine_id?: string | null
          priorita?: string
          responsabile?: string | null
          scadenza?: string | null
          soluzione?: string | null
          stato?: string
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "segnalazioni_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "segnalazioni_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "segnalazioni_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "segnalazioni_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "segnalazioni_ordine_id_fkey"
            columns: ["ordine_id"]
            isOneToOne: false
            referencedRelation: "ordini_contabili"
            referencedColumns: ["id"]
          },
        ]
      }
      segnalazioni_eventi: {
        Row: {
          created_at: string
          descrizione: string | null
          documento_id: string | null
          id: string
          meta: Json | null
          segnalazione_id: string
          stato_nuovo: string | null
          stato_precedente: string | null
          tipo_evento: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descrizione?: string | null
          documento_id?: string | null
          id?: string
          meta?: Json | null
          segnalazione_id: string
          stato_nuovo?: string | null
          stato_precedente?: string | null
          tipo_evento: string
          user_id: string
        }
        Update: {
          created_at?: string
          descrizione?: string | null
          documento_id?: string | null
          id?: string
          meta?: Json | null
          segnalazione_id?: string
          stato_nuovo?: string | null
          stato_precedente?: string | null
          tipo_evento?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "segnalazioni_eventi_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documenti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "segnalazioni_eventi_segnalazione_id_fkey"
            columns: ["segnalazione_id"]
            isOneToOne: false
            referencedRelation: "segnalazioni"
            referencedColumns: ["id"]
          },
        ]
      }
      statistiche_esterne: {
        Row: {
          azienda_id: string
          cliente_id: string
          created_at: string
          created_by: string | null
          fatturato: number
          fonte: string
          id: string
          import_id: string | null
          nome_cliente_documento: string | null
          note: string | null
          periodo_al: string
          periodo_dal: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          azienda_id: string
          cliente_id: string
          created_at?: string
          created_by?: string | null
          fatturato: number
          fonte?: string
          id?: string
          import_id?: string | null
          nome_cliente_documento?: string | null
          note?: string | null
          periodo_al: string
          periodo_dal: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          azienda_id?: string
          cliente_id?: string
          created_at?: string
          created_by?: string | null
          fatturato?: number
          fonte?: string
          id?: string
          import_id?: string | null
          nome_cliente_documento?: string | null
          note?: string | null
          periodo_al?: string
          periodo_dal?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "statistiche_esterne_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "statistiche_esterne_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      storico_trattative: {
        Row: {
          carta_scelta: string | null
          cliente_id: string | null
          cliente_nome: string
          costo_acquisto: number | null
          created_at: string
          dati_carte: Json | null
          esito: string | null
          id: string
          margine_target: number | null
          note: string | null
          obiettivo: string
          pezzi_per_cartone: number
          prezzo_listino: number
          prodotto_nome: string
          quantita_cartoni: number
          quantita_pezzi: number
          sconto_richiesto: number | null
          tipologia_cliente: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          carta_scelta?: string | null
          cliente_id?: string | null
          cliente_nome: string
          costo_acquisto?: number | null
          created_at?: string
          dati_carte?: Json | null
          esito?: string | null
          id?: string
          margine_target?: number | null
          note?: string | null
          obiettivo: string
          pezzi_per_cartone?: number
          prezzo_listino: number
          prodotto_nome: string
          quantita_cartoni?: number
          quantita_pezzi?: number
          sconto_richiesto?: number | null
          tipologia_cliente?: string
          user_id: string
        }
        Update: {
          carta_scelta?: string | null
          cliente_id?: string | null
          cliente_nome?: string
          costo_acquisto?: number | null
          created_at?: string
          dati_carte?: Json | null
          esito?: string | null
          id?: string
          margine_target?: number | null
          note?: string | null
          obiettivo?: string
          pezzi_per_cartone?: number
          prezzo_listino?: number
          prodotto_nome?: string
          quantita_cartoni?: number
          quantita_pezzi?: number
          sconto_richiesto?: number | null
          tipologia_cliente?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "storico_trattative_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
        ]
      }
      template_trattativa: {
        Row: {
          created_at: string
          extra_default: string | null
          id: string
          nome: string
          note: string | null
          obiettivo_default: string
          omaggio_default: string | null
          sconto_max_percentuale: number | null
          tipologia_cliente: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          extra_default?: string | null
          id?: string
          nome: string
          note?: string | null
          obiettivo_default?: string
          omaggio_default?: string | null
          sconto_max_percentuale?: number | null
          tipologia_cliente?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          extra_default?: string | null
          id?: string
          nome?: string
          note?: string | null
          obiettivo_default?: string
          omaggio_default?: string | null
          sconto_max_percentuale?: number | null
          tipologia_cliente?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      visit_preparations: {
        Row: {
          analisi_concorrenza: string | null
          argomenti_vendita: string | null
          cliente_id: string
          contenuto_completo: Json | null
          created_at: string
          domande_consigliate: string | null
          id: string
          obiettivo_visita: string | null
          obiezioni_previste: string | null
          proposta_consigliata: string | null
          prossima_azione: string | null
          riepilogo_cliente: string | null
          status: string
          storico_commerciale: string | null
          updated_at: string
          user_id: string
          visit_date: string | null
        }
        ComputedFields: never
        Insert: {
          analisi_concorrenza?: string | null
          argomenti_vendita?: string | null
          cliente_id: string
          contenuto_completo?: Json | null
          created_at?: string
          domande_consigliate?: string | null
          id?: string
          obiettivo_visita?: string | null
          obiezioni_previste?: string | null
          proposta_consigliata?: string | null
          prossima_azione?: string | null
          riepilogo_cliente?: string | null
          status?: string
          storico_commerciale?: string | null
          updated_at?: string
          user_id: string
          visit_date?: string | null
        }
        Update: {
          analisi_concorrenza?: string | null
          argomenti_vendita?: string | null
          cliente_id?: string
          contenuto_completo?: Json | null
          created_at?: string
          domande_consigliate?: string | null
          id?: string
          obiettivo_visita?: string | null
          obiezioni_previste?: string | null
          proposta_consigliata?: string | null
          prossima_azione?: string | null
          riepilogo_cliente?: string | null
          status?: string
          storico_commerciale?: string | null
          updated_at?: string
          user_id?: string
          visit_date?: string | null
        }
        Relationships: []
      }
      visit_reports: {
        Row: {
          campioni_lasciati: string | null
          cliente_id: string
          concorrenza_rilevata: Json | null
          created_at: string
          data_follow_up: string | null
          data_visita: string
          esito: string | null
          espositori_richiesti: string | null
          id: string
          interesse_cliente: string | null
          materiale_promozionale: string | null
          note: string | null
          obiezioni: string | null
          ordine_preso: boolean | null
          prodotti_ordinati: Json | null
          prodotti_proposti: Json | null
          prodotti_proposti_non_ordinati: Json | null
          promozioni_discusse: string | null
          prossima_azione: string | null
          risposte_date: string | null
          umore_cliente: string | null
          updated_at: string
          user_id: string
          valore_ordine: number | null
          visit_preparation_id: string | null
        }
        ComputedFields: never
        Insert: {
          campioni_lasciati?: string | null
          cliente_id: string
          concorrenza_rilevata?: Json | null
          created_at?: string
          data_follow_up?: string | null
          data_visita?: string
          esito?: string | null
          espositori_richiesti?: string | null
          id?: string
          interesse_cliente?: string | null
          materiale_promozionale?: string | null
          note?: string | null
          obiezioni?: string | null
          ordine_preso?: boolean | null
          prodotti_ordinati?: Json | null
          prodotti_proposti?: Json | null
          prodotti_proposti_non_ordinati?: Json | null
          promozioni_discusse?: string | null
          prossima_azione?: string | null
          risposte_date?: string | null
          umore_cliente?: string | null
          updated_at?: string
          user_id: string
          valore_ordine?: number | null
          visit_preparation_id?: string | null
        }
        Update: {
          campioni_lasciati?: string | null
          cliente_id?: string
          concorrenza_rilevata?: Json | null
          created_at?: string
          data_follow_up?: string | null
          data_visita?: string
          esito?: string | null
          espositori_richiesti?: string | null
          id?: string
          interesse_cliente?: string | null
          materiale_promozionale?: string | null
          note?: string | null
          obiezioni?: string | null
          ordine_preso?: boolean | null
          prodotti_ordinati?: Json | null
          prodotti_proposti?: Json | null
          prodotti_proposti_non_ordinati?: Json | null
          promozioni_discusse?: string | null
          prossima_azione?: string | null
          risposte_date?: string | null
          umore_cliente?: string | null
          updated_at?: string
          user_id?: string
          valore_ordine?: number | null
          visit_preparation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "visit_reports_visit_preparation_id_fkey"
            columns: ["visit_preparation_id"]
            isOneToOne: false
            referencedRelation: "visit_preparations"
            referencedColumns: ["id"]
          },
        ]
      }
      visite: {
        Row: {
          cliente_id: string
          created_at: string
          deleted_at: string | null
          esito: string | null
          giro_id: string
          id: string
          note: string | null
          orario_effettivo: string | null
          orario_previsto: string | null
          ordine_visita: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          created_at?: string
          deleted_at?: string | null
          esito?: string | null
          giro_id: string
          id?: string
          note?: string | null
          orario_effettivo?: string | null
          orario_previsto?: string | null
          ordine_visita?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          cliente_id?: string
          created_at?: string
          deleted_at?: string | null
          esito?: string | null
          giro_id?: string
          id?: string
          note?: string | null
          orario_effettivo?: string | null
          orario_previsto?: string | null
          ordine_visita?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visite_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visite_giro_id_fkey"
            columns: ["giro_id"]
            isOneToOne: false
            referencedRelation: "giri_visita"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      cestino_items: {
        Row: {
          deleted_at: string | null
          id: string | null
          nome: string | null
          tipo: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      ordini_contabili: {
        Row: {
          aliquota_prevista: number | null
          anno_pagamento: number | null
          azienda_id: string | null
          cliente_id: string | null
          codice: string | null
          condizione_applicata_id: string | null
          condizioni_commerciali: string | null
          created_at: string | null
          created_by: string | null
          data_conferma: string | null
          data_consegna_effettiva: string | null
          data_consegna_prevista: string | null
          data_incasso_provvigione: string | null
          data_ordine: string | null
          data_rif: string | null
          deleted_at: string | null
          destinazione_consegna: string | null
          estratto_riga_id: string | null
          fiscal_data: Json | null
          fiscal_mandate_id: string | null
          fiscal_subject_id: string | null
          id: string | null
          importo_provvigione_pagata: number | null
          metodo_pagamento_provvigione: string | null
          note: string | null
          note_consegna: string | null
          note_provvigione: string | null
          problema_consegna: string | null
          prodotti: number | null
          provvigione_pagata: boolean | null
          provvigione_prevista: number | null
          provvigione_riconosciuta: number | null
          provvigione_stato: string | null
          riconciliazione_pagamento_id: string | null
          riferimento_pagamento_provvigione: string | null
          righe_stralcio: number | null
          sconto: number | null
          sconto_merce: number | null
          stand_by_data_inizio: string | null
          stand_by_data_prevista: string | null
          stand_by_motivo: string | null
          stand_by_note: string | null
          stand_by_prodotto_bloccato: string | null
          stato_consegna: string | null
          stato_provvigione: string | null
          status: Database["public"]["Enums"]["order_status"] | null
          tipo_pagamento: string | null
          totale: number | null
          trimestre_pagamento: number | null
          updated_at: string | null
          updated_by: string | null
          user_id: string | null
          verificato_conferma: boolean | null
          verificato_conferma_at: string | null
          version: number | null
        }
        ComputedFields: never
        Insert: {
          aliquota_prevista?: number | null
          anno_pagamento?: number | null
          azienda_id?: string | null
          cliente_id?: string | null
          codice?: string | null
          condizione_applicata_id?: string | null
          condizioni_commerciali?: string | null
          created_at?: string | null
          created_by?: string | null
          data_conferma?: string | null
          data_consegna_effettiva?: string | null
          data_consegna_prevista?: string | null
          data_incasso_provvigione?: string | null
          data_ordine?: string | null
          data_rif?: never
          deleted_at?: string | null
          destinazione_consegna?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: Json | null
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string | null
          importo_provvigione_pagata?: number | null
          metodo_pagamento_provvigione?: string | null
          note?: string | null
          note_consegna?: string | null
          note_provvigione?: string | null
          problema_consegna?: string | null
          prodotti?: number | null
          provvigione_pagata?: boolean | null
          provvigione_prevista?: number | null
          provvigione_riconosciuta?: number | null
          provvigione_stato?: string | null
          riconciliazione_pagamento_id?: string | null
          riferimento_pagamento_provvigione?: string | null
          righe_stralcio?: number | null
          sconto?: number | null
          sconto_merce?: number | null
          stand_by_data_inizio?: string | null
          stand_by_data_prevista?: string | null
          stand_by_motivo?: string | null
          stand_by_note?: string | null
          stand_by_prodotto_bloccato?: string | null
          stato_consegna?: string | null
          stato_provvigione?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          tipo_pagamento?: string | null
          totale?: number | null
          trimestre_pagamento?: number | null
          updated_at?: string | null
          updated_by?: string | null
          user_id?: string | null
          verificato_conferma?: boolean | null
          verificato_conferma_at?: string | null
          version?: number | null
        }
        Update: {
          aliquota_prevista?: number | null
          anno_pagamento?: number | null
          azienda_id?: string | null
          cliente_id?: string | null
          codice?: string | null
          condizione_applicata_id?: string | null
          condizioni_commerciali?: string | null
          created_at?: string | null
          created_by?: string | null
          data_conferma?: string | null
          data_consegna_effettiva?: string | null
          data_consegna_prevista?: string | null
          data_incasso_provvigione?: string | null
          data_ordine?: string | null
          data_rif?: never
          deleted_at?: string | null
          destinazione_consegna?: string | null
          estratto_riga_id?: string | null
          fiscal_data?: Json | null
          fiscal_mandate_id?: string | null
          fiscal_subject_id?: string | null
          id?: string | null
          importo_provvigione_pagata?: number | null
          metodo_pagamento_provvigione?: string | null
          note?: string | null
          note_consegna?: string | null
          note_provvigione?: string | null
          problema_consegna?: string | null
          prodotti?: number | null
          provvigione_pagata?: boolean | null
          provvigione_prevista?: number | null
          provvigione_riconosciuta?: number | null
          provvigione_stato?: string | null
          riconciliazione_pagamento_id?: string | null
          riferimento_pagamento_provvigione?: string | null
          righe_stralcio?: number | null
          sconto?: number | null
          sconto_merce?: number | null
          stand_by_data_inizio?: string | null
          stand_by_data_prevista?: string | null
          stand_by_motivo?: string | null
          stand_by_note?: string | null
          stand_by_prodotto_bloccato?: string | null
          stato_consegna?: string | null
          stato_provvigione?: string | null
          status?: Database["public"]["Enums"]["order_status"] | null
          tipo_pagamento?: string | null
          totale?: number | null
          trimestre_pagamento?: number | null
          updated_at?: string | null
          updated_by?: string | null
          user_id?: string | null
          verificato_conferma?: boolean | null
          verificato_conferma_at?: string | null
          version?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ordini_azienda_id_fkey"
            columns: ["azienda_id"]
            isOneToOne: false
            referencedRelation: "aziende"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clienti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_condizione_applicata_id_fkey"
            columns: ["condizione_applicata_id"]
            isOneToOne: false
            referencedRelation: "provvigioni_condizioni"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_estratto_riga_id_fkey"
            columns: ["estratto_riga_id"]
            isOneToOne: false
            referencedRelation: "estratti_provvigioni_righe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_fiscal_mandate_id_fkey"
            columns: ["fiscal_mandate_id"]
            isOneToOne: false
            referencedRelation: "fiscal_mandates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_fiscal_subject_id_fkey"
            columns: ["fiscal_subject_id"]
            isOneToOne: false
            referencedRelation: "fiscal_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordini_riconciliazione_pagamento_id_fkey"
            columns: ["riconciliazione_pagamento_id"]
            isOneToOne: false
            referencedRelation: "riconciliazioni_pagamenti"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_commercial_proposal: {
        Args: {
          p_accepted_on: string
          p_apply_conditions: boolean
          p_apply_prices: boolean
          p_evidence_document_id?: string
          p_expected_version?: number
          p_notes?: string
          p_proposal_id: string
        }
        Returns: string
      }
      agency_data_owner: { Args: { _uid: string }; Returns: string }
      agency_owner_id: { Args: Record<PropertyKey, never>; Returns: string }
      agente_email_abbina: {
        Args: { p_token_hash: string }
        Returns: undefined
      }
      agente_email_annulla_lotto: {
        Args: { p_lotto: string; p_token: string }
        Returns: Json
      }
      agente_email_applica: {
        Args: { p_azione: Json; p_token: string }
        Returns: Json
      }
      agente_email_bozza_convertita: {
        Args: { p_bozza: string; p_ordine: string }
        Returns: undefined
      }
      agente_email_chiudi_bozza: {
        Args: { p_bozza: string; p_ordine: string; p_token: string }
        Returns: string
      }
      agente_email_contesto: { Args: { p_token: string }; Returns: Json }
      agente_email_e_titolare: { Args: { p_uid: string }; Returns: boolean }
      agente_email_notifica: {
        Args: {
          p_evento: string
          p_link: string
          p_testo: string
          p_titolo: string
          p_token: string
        }
        Returns: string
      }
      agente_email_ordini: {
        Args: {
          p_al: string
          p_azienda: string
          p_cliente: string
          p_codice?: string
          p_dal: string
          p_id?: string
          p_token: string
        }
        Returns: Json
      }
      agente_email_revoca: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      agente_email_rifiuto: {
        Args: {
          p_casella: string
          p_destinatario: string
          p_message_id: string
          p_token: string
        }
        Returns: undefined
      }
      agente_email_scadenze: {
        Args: { p_numero: string; p_token: string }
        Returns: Json
      }
      agente_email_scollega_conferma: {
        Args: { p_chiave: string; p_token: string }
        Returns: string
      }
      agente_email_sostituisci_bozza: {
        Args: { p_nuova: string; p_token: string; p_vecchia: string }
        Returns: string
      }
      agente_email_sposta_documento: {
        Args: { p_documento: string; p_ordine: string; p_token: string }
        Returns: string
      }
      agente_email_titolare: { Args: { p_token: string }; Returns: string }
      agente_email_verifica_ordine: {
        Args: { p_ordine: string; p_token: string }
        Returns: string
      }
      annulla_fusione_clienti: { Args: { p_fusione: string }; Returns: Json }
      assign_fiscal_mandates: {
        Args: {
          p_agency_type?: string
          p_company_ids: string[]
          p_subject_id: string
          p_valid_from: string
        }
        Returns: undefined
      }
      assistente_esegui: {
        Args: {
          p_automatica?: boolean
          p_conversazione: string
          p_dati: Json
          p_id: string
          p_tipo: string
        }
        Returns: Json
      }
      assistente_ferma: { Args: { p_id: string }; Returns: boolean }
      assistente_lavori_prendi: { Args: { p_token: string }; Returns: Json }
      assistente_lavoro_chiudi: {
        Args: {
          p_errore: string
          p_esito: Json
          p_id: string
          p_link: string
          p_ok: boolean
          p_tentativo: number
          p_testo: string
          p_titolo: string
          p_token: string
        }
        Returns: string
      }
      assistente_permesso: { Args: { p_permesso: string }; Returns: string }
      assistente_quadro: { Args: Record<PropertyKey, never>; Returns: Json }
      assistente_quadro_dati: { Args: { p_uid: string }; Returns: Json }
      assistente_uso: { Args: Record<PropertyKey, never>; Returns: Json }
      assistente_uso_oggi: { Args: Record<PropertyKey, never>; Returns: number }
      attiva_blocco_codici_prodotti: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      calcola_provvigione_prevista: {
        Args: { p_ordine_id: string }
        Returns: number
      }
      cestino_elimina_definitivo: {
        Args: { p_id: string; p_tipo: string }
        Returns: undefined
      }
      cestino_ripristina: {
        Args: { p_id: string; p_tipo: string }
        Returns: undefined
      }
      claim_onedrive_sync: { Args: { p_user_id: string }; Returns: boolean }
      claim_push_consegne: {
        Args: { p_limit?: number }
        Returns: {
          accepted_at: string | null
          attempts: number
          clicked_at: string | null
          created_at: string
          dispositivo_id: string
          error: string | null
          http_status: number | null
          id: string
          next_attempt_at: string
          notifica_id: string
          receipt_token: string
          received_at: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "notifiche_consegne"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      correct_fiscal_attributions: {
        Args: { p_items: Json; p_mandate_id: string }
        Returns: number
      }
      documenti_email_scheda: {
        Args: {
          p_azienda?: string
          p_cliente?: string
          p_limite?: number
          p_offset?: number
        }
        Returns: {
          azienda_id: string
          azienda_nome: string
          cliente_id: string
          cliente_nome: string
          created_at: string
          data_documento: string
          id: string
          mime_type: string
          nome_file: string
          numero_documento: string
          ordine_codice: string
          ordine_id: string
          stato: string
          storage_path: string
          tipo: string
          titolo: string
          totale: number
          versione_di: string
        }[]
      }
      enqueue_notifica: {
        Args: {
          p_azienda_id: string
          p_azienda_nome: string
          p_categoria: string
          p_cliente_id: string
          p_cliente_nome: string
          p_event_key: string
          p_importo: number
          p_link: string
          p_metadata: Json
          p_ordine_id: string
          p_push_mode?: string
          p_recipients: string[]
          p_testo: string
          p_titolo: string
        }
        Returns: number
      }
      format_euro_it: { Args: { p: number }; Returns: string }
      fusione_aggregati: { Args: { p_ids: string[] }; Returns: Json }
      fusione_colonne_cliente: {
        Args: Record<PropertyKey, never>
        Returns: {
          colonna: string
          pk: string
          tabella: string
        }[]
      }
      fusione_piva_norm: { Args: { p: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_storico_ordini_pronto: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_accepted_proposal_file: { Args: { p_path: string }; Returns: boolean }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_agency_member: { Args: { _uid: string }; Returns: boolean }
      is_agency_member_text: { Args: { _uid: string }; Returns: boolean }
      merge_prodotti: {
        Args: {
          p_duplicate_ids: string[]
          p_note?: string
          p_primary_id: string
        }
        Returns: undefined
      }
      norm_codice_prodotto: { Args: { c: string }; Returns: string }
      notifica_destinatari: { Args: { p_owner: string }; Returns: string[] }
      notifiche_diagnostica: { Args: Record<PropertyKey, never>; Returns: Json }
      order_years: {
        Args: Record<PropertyKey, never>
        Returns: {
          anno: number
          ordini: number
          ordini_con_righe: number
        }[]
      }
      ordine_notificabile: {
        Args: { p_deleted_at: string; p_note: string; p_status: string }
        Returns: boolean
      }
      product_sales_coverage: {
        Args: {
          p_azienda_id?: string
          p_cliente_id?: string
          p_from: string
          p_to: string
        }
        Returns: {
          ordini_con_righe: number
          ordini_inclusi: number
          ordini_senza_righe: number
          valore_con_righe: number
          valore_ordini: number
          valore_senza_righe: number
        }[]
      }
      product_sales_stats: {
        Args: {
          p_azienda_id?: string
          p_cliente_id?: string
          p_from: string
          p_prodotto_id?: string
          p_to: string
        }
        Returns: {
          attivo: boolean
          azienda_id: string
          azienda_nome: string
          cartoni: number
          codice: string
          fatturato: number
          formato: string
          nome: string
          omaggio_cartoni: number
          omaggio_pezzi: number
          ordini: number
          pezzi: number
          pezzi_sfusi: number
          prodotto_id: string
          righe: number
          righe_senza_confezione: number
        }[]
      }
      purge_cestino_expired: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      register_push_device: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_nome: string
          p_p256dh: string
          p_piattaforma: string
          p_user_agent: string
        }
        Returns: string
      }
      remove_commercial_proposal: { Args: { p_id: string }; Returns: undefined }
      riepilogo_cliente: { Args: { p_cliente: string }; Returns: Json }
      salva_modifica_ordine: {
        Args: {
          p_operazione: string
          p_ordine_id: string
          p_righe_aggiornate?: Json
          p_righe_nuove?: Json
          p_righe_rimosse?: string[]
          p_testata: Json
          p_versione_attesa: number
        }
        Returns: Json
      }
      save_commission_receipt: {
        Args: {
          p_receipt: Json
          p_receipt_id?: string
          p_remove?: boolean
          p_source: string
          p_source_id: string
        }
        Returns: string
      }
      set_riordino_tolleranza: {
        Args: { p_tolleranza: number }
        Returns: number
      }
      stati_email_ordini: { Args: { p_ordini: string[] }; Returns: Json }
      stato_blocco_codici_prodotti: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      trova_condizione_provvigione: {
        Args: {
          p_azienda_id: string
          p_categoria: string
          p_cliente_id: string
          p_data: string
          p_prodotto_id: string
          p_user_id: string
        }
        Returns: {
          applica_su_resi: boolean
          arrotondamento: string
          azienda_id: string
          calcolo_su: string
          categoria: string | null
          cliente_id: string | null
          created_at: string
          id: string
          note: string | null
          percentuale: number
          priorita: number
          prodotto_id: string | null
          updated_at: string
          user_id: string
          valido_a: string | null
          valido_da: string
        }
        SetofOptions: {
          from: "*"
          to: "provvigioni_condizioni"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      unisci_clienti: {
        Args: {
          p_esegui?: boolean
          p_origine?: string
          p_tenere: string
          p_unire: string
        }
        Returns: Json
      }
      unregister_push_device: {
        Args: { p_endpoint: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "agente"
        | "collaboratore"
        | "amministrazione"
        | "brand_ambassador"
        | "readonly"
      client_status: "premium" | "standard" | "nuovo"
      company_status: "attivo" | "in_pausa"
      documento_entita:
        | "ordine"
        | "cliente"
        | "azienda"
        | "provvigione"
        | "segnalazione"
        | "generico"
      documento_tipo:
        | "ordine_originale"
        | "conferma_ordine"
        | "fattura"
        | "nota_credito"
        | "contratto"
        | "listino"
        | "accordo_provv"
        | "promo"
        | "email"
        | "estratto_provv"
        | "altro"
      event_type: "meeting" | "presentazione" | "visita" | "altro"
      order_status:
        | "in_attesa"
        | "spedito"
        | "completato"
        | "annullato"
        | "stand_by"
      reminder_priority: "alta" | "media" | "bassa"
      reminder_type: "call" | "email" | "documento" | "scadenza"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "agente",
        "collaboratore",
        "amministrazione",
        "brand_ambassador",
        "readonly",
      ],
      client_status: ["premium", "standard", "nuovo"],
      company_status: ["attivo", "in_pausa"],
      documento_entita: [
        "ordine",
        "cliente",
        "azienda",
        "provvigione",
        "segnalazione",
        "generico",
      ],
      documento_tipo: [
        "ordine_originale",
        "conferma_ordine",
        "fattura",
        "nota_credito",
        "contratto",
        "listino",
        "accordo_provv",
        "promo",
        "email",
        "estratto_provv",
        "altro",
      ],
      event_type: ["meeting", "presentazione", "visita", "altro"],
      order_status: [
        "in_attesa",
        "spedito",
        "completato",
        "annullato",
        "stand_by",
      ],
      reminder_priority: ["alta", "media", "bassa"],
      reminder_type: ["call", "email", "documento", "scadenza"],
    },
  },
} as const
