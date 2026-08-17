from fastapi.testclient import TestClient
from app.main import app

def test_preflight_options_allowed_for_profiles():
    headers = {
        "Origin": "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
    }
    client = TestClient(app)
    resp = client.options("/profiles/", headers=headers)

    assert resp.status_code in (200, 204)
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:3000"
