"""School OAuth and self-service timetable requests; credentials stay in memory."""

import base64
import hashlib
import secrets
import time
from urllib.parse import urlencode

import jwt
import requests


ISSUER = "https://api.tongji.edu.cn/keycloak/realms/OpenPlatform"
API = "https://api.tongji.edu.cn"
SCOPES = "openid rt_onetongji_student_timetable rt_onetongji_school_calendar_current_term_calendar"


class SchoolError(Exception):
    pass


class SchoolClient:
    def __init__(self, client_id, redirect_uri, client_secret=""):
        self.client_id = client_id
        self.redirect_uri = redirect_uri
        self.client_secret = client_secret
        self.http = requests.Session()

    def authorize(self):
        flow = {
            "state": secrets.token_urlsafe(32),
            "nonce": secrets.token_urlsafe(32),
            "verifier": secrets.token_urlsafe(48),
            "created": time.time(),
        }
        challenge = base64.urlsafe_b64encode(
            hashlib.sha256(flow["verifier"].encode()).digest()
        ).rstrip(b"=").decode()
        query = {
            "client_id": self.client_id, "redirect_uri": self.redirect_uri,
            "response_type": "code", "scope": SCOPES,
            "state": flow["state"], "nonce": flow["nonce"],
            "code_challenge_method": "S256", "code_challenge": challenge,
            "kc_idp_hint": "tjiam",
        }
        return flow, ISSUER + "/protocol/openid-connect/auth?" + urlencode(query)

    def request_json(self, url, *, form=None, token=None):
        headers = {"Accept": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        try:
            response = self.http.request(
                "POST" if form is not None else "GET", url, data=form,
                headers=headers, timeout=15, allow_redirects=False,
            )
        except requests.RequestException:
            raise SchoolError("学校接口连接未完成，请在当前页面重试。") from None
        if response.status_code == 401:
            raise SchoolError("学校登录已失效，请重新登录。")
        if not 200 <= response.status_code < 300:
            raise SchoolError(f"学校接口返回 HTTP {response.status_code}。")
        try:
            data = response.json()
        except ValueError:
            raise SchoolError("学校接口没有返回可读取的数据。") from None
        if not isinstance(data, dict):
            raise SchoolError("学校接口数据结构不符合预期。")
        return data

    def token(self, form):
        form = {**form, "client_id": self.client_id}
        if self.client_secret:
            form["client_secret"] = self.client_secret
        data = self.request_json(API + "/v1/token", form=form)
        if not isinstance(data.get("access_token"), str):
            raise SchoolError("未取得学校访问令牌。")
        data["expires_at"] = time.time() + int(data.get("expires_in", 0))
        return data

    def exchange(self, code, flow):
        data = self.token({
            "grant_type": "authorization_code", "code": code,
            "code_verifier": flow["verifier"], "redirect_uri": self.redirect_uri,
        })
        try:
            encoded = data["id_token"]
            header = jwt.get_unverified_header(encoded)
            keys = self.request_json(ISSUER + "/protocol/openid-connect/certs")
            jwk = next(k for k in keys["keys"]
                       if k.get("kid") == header.get("kid")
                       and k.get("kty") == "RSA" and k.get("use") == "sig")
            claims = jwt.decode(
                encoded, jwt.PyJWK.from_dict(jwk).key, algorithms=["RS256"],
                audience=self.client_id, issuer=ISSUER, leeway=30,
                options={"require": ["exp", "iat", "sub"]},
            )
            if not secrets.compare_digest(str(claims.get("nonce", "")), flow["nonce"]):
                raise ValueError("nonce")
            if claims.get("azp", self.client_id) != self.client_id:
                raise ValueError("audience")
            userinfo = self.request_json(
                ISSUER + "/protocol/openid-connect/userinfo", token=data["access_token"]
            )
            if userinfo.get("sub") != claims["sub"]:
                raise ValueError("subject")
        except (KeyError, StopIteration, TypeError, ValueError, jwt.PyJWTError):
            raise SchoolError("学校登录身份校验未完成，请重新登录。") from None
        data.pop("id_token", None)
        return data

    def refresh(self, credentials):
        if not credentials.get("refresh_token"):
            raise SchoolError("请重新完成学校登录。")
        data = self.token({"grant_type": "refresh_token",
                           "refresh_token": credentials["refresh_token"]})
        data.setdefault("refresh_token", credentials["refresh_token"])
        data.pop("id_token", None)
        return data

    def read_dataset(self, key, credentials):
        paths = {
            "timetable": "/v1/rt/onetongji/student_timetable",
            "calendar": "/v1/rt/onetongji/school_calendar_current_term_calendar",
        }
        payload = self.request_json(API + paths[key], token=credentials["access_token"])
        if payload.get("code") != "A00000":
            raise SchoolError("学校尚未返回该项课程数据。")
        return payload.get("data")
