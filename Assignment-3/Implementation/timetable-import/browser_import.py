"""Visible local browser: user logs in; program opens and reads their timetable."""

from pathlib import Path
from contextlib import ExitStack
from datetime import datetime, timedelta, timezone
import json
import time

from playwright.sync_api import Error as BrowserError, sync_playwright
from campus import DICTIONARY_PATH, dictionary_entries


class BrowserImportError(Exception):
    pass


class ImportCancelled(Exception):
    pass


def collect_timetable(cancel, progress):
    source = (Path(__file__).parent / 'static' / 'extractor.js').read_text(encoding='utf-8')
    browser = None
    try:
        with sync_playwright() as playwright, ExitStack() as cleanup:
            progress('opening', '正在打开学校登录窗口…')
            browser = playwright.chromium.launch(channel='msedge', headless=False)
            cleanup.callback(browser.close)
            context = browser.new_context(accept_downloads=False, locale='zh-CN')
            cleanup.callback(context.close)
            page = context.new_page()
            page.goto('https://1.tongji.edu.cn/', wait_until='domcontentloaded', timeout=60000)
            progress('login', '请在新窗口完成学校登录，登录后会自动打开课表。')

            def wait_for(check, seconds, error, argument=None):
                deadline = time.monotonic() + seconds
                while time.monotonic() < deadline:
                    if cancel.is_set():
                        raise ImportCancelled()
                    if page.is_closed():
                        raise BrowserImportError('学校窗口已关闭，请重新点击导入。')
                    try:
                        if page.evaluate(check, argument):
                            return
                    except BrowserError:
                        pass  # A school-controlled navigation can replace the document.
                    page.wait_for_timeout(500)
                raise BrowserImportError(error)

            # Return only a boolean. Account objects and login tokens stay in the browser.
            wait_for("""() => location.hostname === '1.tongji.edu.cn'
                && Boolean(window.vueApp?.$store?.state?.session?.user)
                && !['/ssologin','/login','/localLogin'].includes(location.pathname)""",
                600, '学校登录尚未完成，请重新点击导入。')
            page.evaluate(source)
            wait_for("""() => {
                try {return Boolean(window.TongjiCourseExtractor.findTimetableEntry(window));}
                catch {return false;}
            }""", 20, '当前账号菜单未提供本人课表入口，请查看学校窗口。')
            target = page.evaluate('() => window.TongjiCourseExtractor.findTimetableEntry(window)')
            progress('navigating', '登录已完成，正在自动打开“我的课表”…')
            page.evaluate("""(target) => {
                const pending = window.vueApp.$router.push(target);
                if (pending && typeof pending.catch === 'function') pending.catch(() => {});
            }""", target)
            wait_for("""(target) => location.hostname === '1.tongji.edu.cn'
                && window.vueApp?.$route?.path === target""",
                60, '学校页面没有进入“我的课表”，请查看学校窗口中的提示。', target.split('?')[0])
            page.evaluate(source)
            progress('reading', '正在等待课表加载并提取课程…')
            wait_for("""() => {
                try {return window.TongjiCourseExtractor.extract(window).courses.length > 0;}
                catch {return false;}
            }""", 90, '课表尚未显示课程，请查看学校窗口中的学期与查询结果。')
            if cancel.is_set():
                raise ImportCancelled()
            payload = page.evaluate('() => window.TongjiCourseExtractor.extract(window)')
            payload['source']['page_path'] = target.split('?')[0]
            progress('reading', '课程已读取，正在核对学校校区字典…')
            dictionary_script = Path(__file__).parent / 'static' / 'campus-dictionary.js'
            campus = page.evaluate(dictionary_script.read_text(encoding='utf-8'))
            if campus.get('ok'):
                entries = dictionary_entries(campus['entries'])
                if entries:
                    payload['campus_dictionary'] = entries
                    record = {'dictionary_key': 'X_XQ',
                              'source_url': 'https://1.tongji.edu.cn/api/commonservice/dictionary/query',
                              'request': {'lang': 'cn', 'type': 'allChild', 'keys': ['X_XQ']},
                              'retrieved_at': datetime.now(timezone(timedelta(hours=8))).isoformat(),
                              'entries': entries}
                    DICTIONARY_PATH.write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            # Closing this fresh context also removes its school login session.
            return payload
    except (BrowserImportError, ImportCancelled):
        raise
    except BrowserError:
        raise BrowserImportError('学校浏览器操作未完成，请重新点击导入。') from None
