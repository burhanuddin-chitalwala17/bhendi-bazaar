/**
 * video-input U1 (D3): the private store's multipart calls, against a stubbed `fetch`. No bucket exists here: this proves the
 * shape of each request and how each answer is read, not that R2 accepts it (docs/INTEGRATIONS.md says so).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abortParts, completeParts, deleteObject, headObject, listParts, presignGet, presignPart, presignPut, readObject, startParts, UploadGone, UploadRejected } from "@server/content/private-media/private-object-store";

const saved = { ...process.env };
const calls: Array<{ url: string; method: string; body: string; type: string | null }> = [];
let answer: (url: string, method: string) => Response;

beforeEach(() => {
  process.env.VOICE_R2_ACCESS_KEY_ID = "key";
  process.env.VOICE_R2_SECRET_ACCESS_KEY = "secret";
  process.env.VOICE_R2_BUCKET = "private-test";
  process.env.R2_ENDPOINT = "https://acct.r2.test";
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input as RequestInfo, init);
    calls.push({ url: request.url, method: request.method, body: await request.clone().text(), type: request.headers.get("content-type") });
    return answer(request.url, request.method);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  for (const name of ["VOICE_R2_ACCESS_KEY_ID", "VOICE_R2_SECRET_ACCESS_KEY", "VOICE_R2_BUCKET", "R2_ENDPOINT"]) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

const xml = (body: string, status = 200) => new Response(body, { status });

describe("the signed links", () => {
  it("a part's link names the part and the upload, signed, and lives ten minutes (D3)", async () => {
    const url = new URL(await presignPart("video/r1", "UP1", 3));
    expect(url.pathname).toBe("/private-test/video/r1");
    expect(url.searchParams.get("partNumber")).toBe("3");
    expect(url.searchParams.get("uploadId")).toBe("UP1");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
  });

  it("a write link signs the content type and a frame's read link lives five minutes (D5)", async () => {
    const put = new URL(await presignPut("voice/n1", "audio/webm"));
    expect(put.searchParams.get("X-Amz-SignedHeaders")).toContain("content-type");
    const get = new URL(await presignGet("frames/r1/1.jpg"));
    expect(get.searchParams.get("X-Amz-Expires")).toBe("300");
  });
});

describe("multipart (D3)", () => {
  it("starts an upload of one type and returns its id", async () => {
    answer = () => xml("<InitiateMultipartUploadResult><UploadId>UP-9</UploadId></InitiateMultipartUploadResult>");
    expect(await startParts("video/r1", "video/mp4")).toBe("UP-9");
    expect(calls[0]).toMatchObject({ method: "POST", type: "video/mp4" });
    expect(calls[0]!.url).toContain("?uploads");
  });

  it("refuses an answer with no upload id", async () => {
    answer = () => xml("<Nothing/>");
    await expect(startParts("video/r1", "video/mp4")).rejects.toThrow("did not name");
  });

  it("lists the parts received, across pages", async () => {
    const pages = [
      "<ListPartsResult><IsTruncated>true</IsTruncated><NextPartNumberMarker>1</NextPartNumberMarker><Part><PartNumber>1</PartNumber><Size>8388608</Size><ETag>&quot;a&quot;</ETag></Part></ListPartsResult>",
      "<ListPartsResult><IsTruncated>false</IsTruncated><Part><PartNumber>2</PartNumber><Size>100</Size><ETag>\"b\"</ETag></Part></ListPartsResult>",
    ];
    let page = 0;
    answer = () => xml(pages[page++]!);
    const parts = await listParts("video/r1", "UP1");
    expect(parts.map((p) => [p.partNumber, p.size])).toEqual([[1, 8388608], [2, 100]]);
    expect(calls[1]!.url).toContain("part-number-marker=1");
  });

  it("an upload the store does not know is gone, so the caller starts it again (A2)", async () => {
    answer = () => xml("<Error><Code>NoSuchUpload</Code></Error>", 404);
    await expect(listParts("video/r1", "UP1")).rejects.toBeInstanceOf(UploadGone);
  });

  it("completes with the parts in order and each etag as the store gave it", async () => {
    answer = () => xml("<CompleteMultipartUploadResult/>");
    await completeParts("video/r1", "UP1", [{ partNumber: 1, size: 1, etag: '"a"' }, { partNumber: 2, size: 1, etag: '"b"' }]);
    expect(calls[0]!.body).toBe('<CompleteMultipartUpload><Part><PartNumber>1</PartNumber><ETag>"a"</ETag></Part><Part><PartNumber>2</PartNumber><ETag>"b"</ETag></Part></CompleteMultipartUpload>');
    expect(calls[0]!.method).toBe("POST");
  });

  it("a refusal to put the parts together, even one sent as a 200, is rejected; a missing upload is gone", async () => {
    answer = () => xml("<Error><Code>EntityTooSmall</Code></Error>", 400);
    await expect(completeParts("video/r1", "UP1", [])).rejects.toBeInstanceOf(UploadRejected);
    answer = () => xml("<Error><Code>InternalError</Code></Error>", 200);
    await expect(completeParts("video/r1", "UP1", [])).rejects.toBeInstanceOf(UploadRejected);
    answer = () => xml("", 404);
    await expect(completeParts("video/r1", "UP1", [])).rejects.toBeInstanceOf(UploadGone);
  });

  it("aborting an upload already gone is success, and any other failure is not", async () => {
    answer = () => xml("", 404);
    await expect(abortParts("video/r1", "UP1")).resolves.toBeUndefined();
    // 5xx is not used: the signing client retries those with a back-off, which is right in production and slow here.
    answer = () => xml("", 403);
    await expect(abortParts("video/r1", "UP1")).rejects.toThrow("Could not abort");
  });
});

describe("one object", () => {
  it("a HEAD of nothing is null, of something is its size and type", async () => {
    answer = () => new Response(null, { status: 404 });
    expect(await headObject("video/r1")).toBeNull();
    answer = () => new Response(null, { status: 200, headers: { "content-length": "42", "content-type": "video/mp4" } });
    expect(await headObject("video/r1")).toEqual({ contentLength: 42, contentType: "video/mp4" });
  });

  it("a read past the cap is refused without its body, and a delete of nothing is success", async () => {
    answer = () => new Response("x", { status: 200, headers: { "content-length": "999" } });
    await expect(readObject("voice/n1", 10)).rejects.toThrow("over its size limit");
    answer = () => new Response(null, { status: 404 });
    await expect(deleteObject("voice/n1")).resolves.toBeUndefined();
  });
});
