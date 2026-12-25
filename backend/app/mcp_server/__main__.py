"""Run the support-ticket MCP server: ``uv run python -m app.mcp_server``."""

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import SessionLocal
from app.mcp_server.server import create_mcp_server


def main() -> None:
    configure_logging(get_settings().log_level)
    create_mcp_server(SessionLocal).run(transport="streamable-http")


if __name__ == "__main__":
    main()
