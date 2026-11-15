#!/bin/bash -e
install -d "${ROOTFS_DIR}/opt/halo"
cp -a files/payload/. "${ROOTFS_DIR}/opt/halo/"
