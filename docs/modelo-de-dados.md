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
    service_orders ||--o{ service_order_items : "serviços e produtos"
    service_orders ||--o{ payments : "pagamento (anulável)"
    service_orders ||--o{ cancel_requests : "pedido do tablet"
    service_orders ||--o{ inspection_media : "fotos e vídeos"
    service_orders ||--o{ inspection_damage_points : "danos no desenho"
    tenants ||--o{ message_templates : "textos padrão"
    tenants ||--|| order_counters : "numeração das OS"
    tenants ||--o{ audit_logs : "quem fez o quê"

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
    payments {
        string method "pix, debit, credit, cash (+ zero: assinatura, fidelidade, pacote)"
        int amount_cents
        datetime voided_at "correção: anula, nunca apaga"
    }
```

Os snapshots na OS (nome do cliente, placa, modelo, cor, preços dos itens) preservam o histórico
quando o carro muda de dono ou o preço do catálogo muda.
