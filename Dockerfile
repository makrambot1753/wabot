FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates tar unzip && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux -o /usr/local/bin/yt-dlp && chmod +x /usr/local/bin/yt-dlp
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --omit=dev
COPY index.js lookup.js ./
COPY fixtures ./fixtures
RUN mkdir -p auth stickers && chown -R node:node /app
USER node
ENV PORT=7860 FFMPEG=ffmpeg
CMD ["node", "index.js"]
