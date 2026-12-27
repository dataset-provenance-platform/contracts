FROM node:22-alpine
WORKDIR /srv
RUN chown node /srv && install -d -o node /data
USER node
COPY --chown=node package.json package-lock.json ./
RUN --mount=type=cache,target=/home/node/.npm,uid=1000 npm ci --no-audit --no-fund
COPY --chown=node hardhat.config.ts tsconfig.json ./
COPY --chown=node contracts contracts
COPY --chown=node scripts scripts
RUN --mount=type=cache,target=/home/node/.cache/hardhat-nodejs,uid=1000 npx hardhat build
ENV CHAIN_DATA_DIR=/data CHAIN_HOST=0.0.0.0 HARDHAT_DISABLE_TELEMETRY_PROMPT=true
EXPOSE 8545
CMD ["npm", "run", "--silent", "chain"]
