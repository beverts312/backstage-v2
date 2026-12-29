#!/usr/bin/env bash
# Makes the files in examples/media. They are all generated, so nobody else has rights
# to them. Only needed to change them, as they are in the repo. Needs ffmpeg.
set -euo pipefail
cd "$(dirname "$0")/../examples/media"
rm -rf nas s3 gcs
mkdir -p nas/fractal-zoom nas/broken nas/gradient s3/fractal-zoom s3/chimes s3/private gcs/game-of-life

make() { ffmpeg -nostdin -hide_banner -loglevel error -y -fflags +bitexact "$@"; }
exact=(-map_metadata -1 -flags +bitexact)
webm=(-c:v libvpx-vp9 -deadline good -cpu-used 4 -row-mt 1 -pix_fmt yuv420p)
h264=(-c:v libx264 -preset slow -pix_fmt yuv420p -movflags +faststart)
thumb=(-frames:v 1 -update 1 -q:v 6)

# A video with sound: the original in S3, and a smaller proxy in the folder.
fractal="mandelbrot=s=960x540:r=24:end_scale=0.02:end_pts=288:maxiter=600"
hum="aevalsrc='0.08*sin(2*PI*110*t)+0.05*sin(2*PI*165*t)*(1+sin(2*PI*0.25*t))':s=44100"
make -f lavfi -i "$fractal" -f lavfi -i "$hum" -t 12 "${h264[@]}" -crf 38 -c:a aac -b:a 64k "${exact[@]}" s3/fractal-zoom/original.mp4
make -i s3/fractal-zoom/original.mp4 -vf scale=640:-2 "${webm[@]}" -crf 48 -b:v 0 -c:a libopus -b:a 32k "${exact[@]}" nas/fractal-zoom/proxy.webm
make -ss 6 -i s3/fractal-zoom/original.mp4 -vf scale=640:-2 "${thumb[@]}" "${exact[@]}" nas/fractal-zoom/thumb.jpg
cat > nas/fractal-zoom/en.vtt <<'VTT'
WEBVTT

00:00.000 --> 00:04.000
This is the Mandelbrot set.

00:04.000 --> 00:08.000
It has more detail, however far you zoom in.

00:08.000 --> 00:12.000
[Low hum]
VTT

# A silent video, all in Cloud Storage.
life="life=s=160x90:r=12:ratio=0.25:seed=7:mold=12:life_color=#9ae6b4:death_color=#1b3a4b:mold_color=#0f1c24"
make -f lavfi -i "$life" -t 10 -vf scale=640:360:flags=neighbor "${webm[@]}" -crf 50 -b:v 0 "${exact[@]}" gcs/game-of-life/life.webm
make -ss 3 -i gcs/game-of-life/life.webm "${thumb[@]}" "${exact[@]}" gcs/game-of-life/thumb.jpg

# Audio, with a cover.
chimes="aevalsrc='0.3*exp(-2*mod(t,1))*sin(2*PI*t*(523.25*lt(mod(t,4),1)+659.25*between(mod(t,4),1,1.9999)+783.99*between(mod(t,4),2,2.9999)+1046.5*gte(mod(t,4),3)))':s=44100"
make -f lavfi -i "$chimes" -t 16 -c:a libmp3lame -b:a 64k "${exact[@]}" s3/chimes/chimes.mp3
make -f lavfi -i "gradients=n=2:s=480x480:c0=#3b0764:c1=#f59e0b:x0=0:y0=0:x1=480:y1=480:seed=3" "${thumb[@]}" "${exact[@]}" s3/chimes/cover.jpg

# An image.
make -f lavfi -i "gradients=n=2:s=1600x1000:c0=#0b1d51:c1=#fb923c:x0=0:y0=0:x1=0:y1=1000:seed=1" -frames:v 1 -update 1 -q:v 4 "${exact[@]}" nas/gradient/sunset.jpg
make -i nas/gradient/sunset.jpg -vf scale=640:-2 "${thumb[@]}" "${exact[@]}" nas/gradient/thumb.jpg

# For the restricted assets.
make -f lavfi -i "sierpinski=s=960x640:seed=5:type=triangle" -frames:v 1 -update 1 -q:v 14 "${exact[@]}" s3/private/poster.jpg
make -f lavfi -i "aevalsrc='0.2*exp(-3*mod(t,0.5))*sin(2*PI*440*t)':s=44100" -t 4 -c:a libmp3lame -b:a 48k "${exact[@]}" s3/private/jingle.mp3
make -f lavfi -i "rgbtestsrc=s=640x360:r=12" -t 5 "${webm[@]}" -crf 45 -b:v 0 "${exact[@]}" s3/private/session.webm

# Broken ones: files that aren't what they say, and a format that no browser plays.
echo 'This is not a video.' > nas/broken/corrupt.webm
echo 'This is not an image.' > nas/broken/corrupt.jpg
make -f lavfi -i "smptebars=s=720x576:r=25" -t 0.4 -c:v mpeg2video -b:v 1M "${exact[@]}" nas/broken/tape.mxf
