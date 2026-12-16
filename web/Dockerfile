# 1) 빌드
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG BASE_PATH=/gmroad/
ENV BASE_PATH=$BASE_PATH
RUN npm run build

# 2) 서비스 (nginx)
FROM nginx:1.27-alpine
ARG BASE_PATH=/gmroad/
ENV BASE_PATH=$BASE_PATH
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY docker-entrypoint.d/ /docker-entrypoint.d/
RUN chmod +x /docker-entrypoint.d/*.sh
