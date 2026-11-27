"""彻底重启 DSH：结束所有进程 → 等干净 → 重新启动。
用法：python restart-dsh.py
"""
import subprocess
import time
import os

APP = r"C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe"

print("1) 结束所有 DeepSeek Harness 进程...")
subprocess.run(["taskkill", "/IM", "DeepSeek Harness.exe", "/F"], capture_output=True)

print("2) 等待进程完全退出...")
for i in range(20):
    r = subprocess.run(["tasklist", "/FI", "IMAGENAME eq DeepSeek Harness.exe"], capture_output=True, text=True)
    if "DeepSeek Harness.exe" not in r.stdout:
        print("   已全部退出")
        break
    time.sleep(0.5)
else:
    print("   ⚠ 仍有残留进程，请手动检查任务管理器")

print("3) 重新启动 DSH...")
subprocess.Popen([APP], close_fds=True)
print("   已启动")
print("4) 等 15 秒让界面加载...")
time.sleep(15)
print("完成。请打开会话看板，确认底栏没有橙色「需刷新」徽章。")
