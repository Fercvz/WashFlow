"""Aplicação FastAPI do WashFlow."""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy.orm.exc import StaleDataError

from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.modules.auth.router import router as auth_router
from app.modules.catalog.router import router as catalog_router
from app.modules.customers.router import router as customers_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.employees.router import router as employees_router
from app.modules.inspections.router import router as inspections_router
from app.modules.messaging.router import router as messaging_router
from app.modules.service_orders.router import router as orders_router
from app.modules.tenants.router import router as tenants_router


def create_app() -> FastAPI:
    settings = get_settings()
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
    def health() -> dict[str, str]:
        return {"status": "ok"}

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
    ):
        app.include_router(router)
    return app


app = create_app()
