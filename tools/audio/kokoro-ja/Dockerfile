# nullableeth/kokoro-wyoming plus a Japanese text reader. Build: docker build -t kokoro-wyoming-ja .
FROM nullableeth/kokoro-wyoming:latest
# misaki is Kokoro's own text reader. Only its Japanese part is used, so its other dependencies are left out.
RUN pip install --no-cache-dir --break-system-packages fugashi==1.5.2 jaconv==0.5.0 mojimoji==0.0.13 unidic-lite==1.0.8 \
 && pip install --no-cache-dir --break-system-packages --no-deps misaki==0.9.4 \
 && python3 -c "from misaki.cutlet import Cutlet; print(Cutlet()('おかえりなさい、パイロット。')[0])"
COPY japanese.py /app/japanese.py
ENTRYPOINT ["python3", "/app/japanese.py"]
