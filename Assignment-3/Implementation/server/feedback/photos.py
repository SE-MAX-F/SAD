"""仅从标准输入读取已授权反馈的图片，解码后丢弃 EXIF 等元数据。"""
import base64
import json
import sys
from io import BytesIO
from PIL import Image, ImageOps


def clean(encoded):
    data = base64.b64decode(encoded, validate=True)
    if not 0 < len(data) <= 2 * 1024 * 1024:
        raise ValueError()
    with Image.open(BytesIO(data), formats=("JPEG", "PNG")) as image:
        if image.width * image.height > 20_000_000 or getattr(image, 'is_animated', False):
            raise ValueError()
        frame = ImageOps.exif_transpose(image)
        # 保证相机照片同样能进入公告识别，普通截图保留原尺寸。
        frame.thumbnail((3200, 3200), Image.Resampling.LANCZOS)
        if frame.mode in ("RGBA", "LA") or "transparency" in frame.info:
            rgba = frame.convert("RGBA")
            frame = Image.new("RGB", rgba.size, "white")
            frame.paste(rgba, mask=rgba.getchannel("A"))
        frame = frame.convert("RGB")
        frame.info.clear()
        # 统一输出静态 JPEG，控制单次请求的内存占用。
        output = BytesIO()
        frame.save(output, "JPEG", quality=90)
        if output.tell() > 4 * 1024 * 1024:
            output = BytesIO()
            frame.save(output, "JPEG", quality=75)
        if output.tell() > 4 * 1024 * 1024:
            raise ValueError()
        return base64.b64encode(output.getvalue()).decode("ascii")


if __name__ == "__main__":
    try:
        print(json.dumps({"images": [clean(item) for item in json.load(sys.stdin)]}))
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        print('{"invalid":true}')
