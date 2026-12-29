from typing import Any

from pydantic import BaseModel, BeforeValidator, ConfigDict


def _blank_as_none(value: Any) -> Any:
    return None if isinstance(value, str) and not value.strip() else value


# Campo opcional: o formulário manda "" quando a pessoa deixa em branco.
BlankAsNone = BeforeValidator(_blank_as_none)


class Schema(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Ok(Schema):
    ok: bool = True
