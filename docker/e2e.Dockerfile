FROM golang:1.26-alpine

RUN apk add --no-cache bash ca-certificates procps python3

WORKDIR /workspace
