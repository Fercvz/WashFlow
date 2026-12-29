"""Aplicação FastAPI do WashFlow."""

import shutil

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm.exc import StaleDataError

from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.core.monitoring import init_sentry
from app.modules.admin.router import router as admin_router
from app.modules.auth.router import router as auth_router
from app.modules.campaigns.router import router as campaigns_router
from app.modules.catalog.router import router as catalog_router
from app.modules.customer_portal.router import router as portal_router
from app.modules.customers.router import router as customers_router
from app.modules.daily_wages.router import router as daily_wages_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.employees.router import router as employees_router
from app.modules.insights.router import router as insights_router
from app.modules.inspections.router import router as inspections_router
from app.modules.messaging.router import router as messaging_router
from app.modules.notifications.router import router as push_router
from app.modules.privacy.router import router as privacy_router
from app.modules.recurring.router import router as recurring_router
from app.modules.scheduling.router import router as scheduling_router
from app.modules.service_orders.router import router as orders_router
from app.modules.tenants.router import router as tenants_router


def create_app() -> FastAPI:
    settings = get_settings()
    init_sentry()
    app = FastAPI(
        title="WashFlow API",
        version="0.1.0",
        docs_url=None if settings.is_production else "/api/docs",
        openapi_url="/api/openapi.json",
    )
    install_error_handlers(app)

    @app.exception_handler(StaleDataError)
    async def _stale(_: Request, __: StaleDataError) -> JSONResponse:
        return JSONResponse(
            status_code=409,
            content={
                "error": {
                    "code": "stale_version",
                    "message": "Esta OS foi alterada em outro aparelho. Atualize a tela.",
                }
            },
        )

    @app.get("/api/health", tags=["health"])
    def health() -> JSONResponse:
        """Para o monitor de disponibilidade: responde 503 se o disco estiver quase cheio."""
        usage = shutil.disk_usage(settings.storage_dir if settings.storage_dir.exists() else ".")
        used = round(100 * usage.used / usage.total)
        ok = used < 90
        return JSONResponse(
            status_code=200 if ok else 503,
            content={"status": "ok" if ok else "disk_almost_full", "disk_used_percent": used},
        )

    for router in (
        auth_router,
        tenants_router,
        employees_router,
        catalog_router,
        customers_router,
        orders_router,
        inspections_router,
        messaging_router,
        dashboard_router,
        portal_router,
        push_router,
        scheduling_router,
        recurring_router,
        insights_router,
        daily_wages_router,
        campaigns_router,
        privacy_router,
        admin_router,
    ):
        app.include_router(router)
    return app


app = create_app()
