# Modelo de dados (incrementos 0 e 1)

Toda tabela, exceto `tenants`, `users` e `user_sessions`, tem `tenant_id` e RLS. As referências entre
tabelas usam chave composta `(tenant_id, id)`.

```mermaid
erDiagram
    tenants ||--o{ users : "logins"
    users ||--o{ user_sessions : "sessões"
    tenants ||--o{ employees : ""
    tenants ||--o{ vehicle_types : ""
    tenants ||--o{ services : ""
    services ||--o{ service_prices : "preço por tipo"
    vehicle_types ||--o{ service_prices : ""
    tenants ||--o{ products : ""
    customers ||--o{ vehicles : "dono atual"
    vehicle_types ||--o{ vehicles : ""
    customers ||--o{ service_orders : "cliente da época"
    vehicles ||--o{ service_orders : ""
    employees ||--o{ service_orders : "quem atendeu"
    employees ||--o{ daily_wages : "presença e diária (só o dono vê)"
    service_orders ||--o{ service_order_items : "serviços e produtos"
    service_orders ||--o{ payments : "pagamento (anulável)"
    service_orders ||--o{ cancel_requests : "pedido do tablet"
    service_orders ||--o{ inspection_media : "fotos e vídeos"
    service_orders ||--o{ inspection_damage_points : "danos no desenho"
    tenants ||--o{ message_templates : "textos padrão"
    tenants ||--|| order_counters : "numeração das OS"
    tenants ||--o{ audit_logs : "quem fez o quê"
    customers ||--o{ customer_links : "link pessoal (só o hash)"
    service_orders ||--o{ order_extras : "serviço extra sugerido"
    inspection_media |o--o{ order_extras : "foto do motivo"
    users ||--o{ push_subscriptions : "aparelhos com avisos"
    tenants ||--o{ jobs : "fila de avisos e e-mails"

    vehicles {
        string plate_key "forma Mercosul, única por lava-rápido"
        string plate_display "como está no carro"
        string provisional_label "carro sem placa"
    }
    service_orders {
        int number "sequencial por lava-rápido"
        string idempotency_key "toque duplo = mesma OS"
        string status "in_progress, ready, delivered, cancelled"
        string payment_status "pending, paid, receivable"
        int total_cents "subtotal - desconto"
        int version "concorrência entre aparelhos"
    }
    customer_links {
        string token_hash "o código é recalculado por HMAC; o banco não o guarda"
        datetime revoked_at "link trocado: o anterior para na hora"
    }
    order_extras {
        string status "pending, approved, declined, withdrawn"
        int price_cents "preço do tipo do veículo no momento da sugestão"
        string decided_by "Cliente (link pessoal) ou quem registrou no tablet"
    }
    jobs {
        string kind "push, email"
        string status "pending, done, skipped, failed"
        string last_error "só o tipo do erro (sem dados pessoais)"
    }
    payments {
        string method "pix, debit, credit, cash (+ zero: assinatura, fidelidade, pacote)"
        int amount_cents
        datetime voided_at "correção: anula, nunca apaga"
    }
```

Os snapshots na OS (nome do cliente, placa, modelo, cor, preços dos itens) preservam o histórico
quando o carro muda de dono ou o preço do catálogo muda.
