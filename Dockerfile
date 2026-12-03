FROM golang:1.26-alpine AS builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .

ARG VERSION=dev
RUN CGO_ENABLED=0 go build -ldflags "-s -w -X github.com/dunstorm/pm2-go/internal/cli.Version=${VERSION}" -o /out/pm2-go ./cmd/pm2-go

FROM alpine:3.21
RUN apk add --no-cache ca-certificates procps
COPY --from=builder /out/pm2-go /usr/local/bin/pm2-go
ENTRYPOINT ["pm2-go"]
