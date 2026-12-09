/**
 * The site's own words, which a general list of common English words
 * (`most-common-words-by-language`, served by `/suggestion-words`)
 * doesn't rank or doesn't have: courses and lessons, then programming. They
 * join the English list among its everyday words (see `engine.ts`).
 */
export const DOMAIN_WORDS = `
course courses lesson lessons module modules milestone milestones weekly assignment assignments submission submissions
submit submitted quiz quizzes exam exams question questions answer answers practice practise mentor mentors student
students class classes session sessions recording recordings video videos note notes bookmark bookmarks certificate
progress complete completed deadline schedule review reviews feedback score marks grade result results topic topics
example examples exercise exercises solution solutions explanation tutorial resource resources material materials
problem problems concept concepts conceptual bootcamp enroll enrolled enrollment payment coupon dashboard profile
account password message reply comment comments discussion understand understanding doubt doubts instructor batch
syllabus outline announcement announcements leaderboard streak confused stuck

program programs programming programmer code coding compile compiler compilation error errors warning warnings debug
debugging output input print printf scanf cout cin endl variable variables function functions parameter parameters
argument arguments return value values integer integers float double character characters string strings array arrays
pointer pointers reference references structure structures struct object objects inheritance polymorphism
encapsulation abstraction constructor destructor method methods loop loops condition conditions conditional statement
statements operator operators expression expressions boolean true false null void main header library include
namespace standard vector list stack queue tree trees graph graphs node nodes linked hash map set sort sorting search
searching binary linear recursion recursive iteration iterative algorithm algorithms complexity memory allocation
dynamic static global local scope syntax logic logical increment decrement index element elements matrix
multiplication division addition subtraction remainder modulo even odd positive negative prime number numbers digit
digits factorial fibonacci maximum minimum largest smallest sum average count length size pattern triangle keyword
template exception file files stream terminal console editor execute execution runtime segmentation fault overflow
underflow bracket brackets semicolon comma quotation format specifier declaration definition initialize
initialization assign comparison equal greater smaller swap reverse palindrome nested break continue switch default
`;

/**
 * Common Bangla words, roughly most used first: everyday words, then how
 * students ask and tell (verbs in the forms they're typed in), then the
 * course's and programming's own words. Written here because no package has
 * a sound Bangla list — `most-common-words-by-language` lost every vowel sign
 * from its. Spelled the standard way; where two spellings are both common
 * (কিভাবে, কীভাবে), both are in.
 */
export const BANGLA_WORDS = `
আমি আমার আমাকে আমরা আমাদের তুমি তোমার তোমাকে তোমরা তোমাদের আপনি আপনার আপনাকে আপনারা আপনাদের তারা তাদের তাকে
কেন কিভাবে কীভাবে কেমন কখন কোন কোনো কোথায় উনি উনার ওনার এটা ওটা সেটা এটি সেটি এগুলো ওগুলো সেগুলো এখানে ওখানে সেখানে
কোথাও কেউ কিছু কিছুই সবাই সবকিছু নিজের নিজে কয়টা কতটুকু কাকে এবং কিন্তু অথবা তাহলে তবে যদি যেহেতু কারণ তাই
তারপর আবার এখনো এখনও এখন আগে পরে শুধু শুধুমাত্র অনেক একটু খুব আরো আরও সবচেয়ে প্রায় হয়তো অবশ্যই আসলে মানে যেমন
যেটা যখন তখন সাথে সঙ্গে জন্য থেকে দিয়ে নিয়ে পর্যন্ত মধ্যে ভিতরে ভেতরে বাইরে উপরে নিচে পাশে দিকে বিষয়ে সম্পর্কে ছাড়া
হ্যাঁ ঠিক ঠিকমতো ভালো খারাপ সঠিক ভুল নতুন পুরনো পুরোনো সহজ কঠিন জরুরি দরকার প্রয়োজন সম্ভব অসম্ভব আলাদা একই
সাধারণ বিশেষ গুরুত্বপূর্ণ পরিষ্কার স্পষ্ট ধন্যবাদ অনুগ্রহ দয়া স্যার ভাইয়া আপু ম্যাম আসসালামু আলাইকুম শুভেচ্ছা অভিনন্দন

করা করি করছি করেছি করলাম করিনি করব করবো করেন করছেন করেছেন করবেন করতে করলে করার করুন করো করেছে করছে করবে
হয় হবে হয়েছে হচ্ছে হলে হতে হলো হয়ে হয়নি হয়েছিল পারি পারছি পারব পারবো পারেন পারবেন পারছে পারে পারলে পারিনি
পেরেছি দেখা দেখি দেখছি দেখেছি দেখতে দেখুন দেখাবেন দেখান বলা বলি বলছি বলেছি বলতে বলুন বলবেন বলেন বলেছিলেন জানি
জানা জানতে জানাবেন জানান জানাবো জানানো বুঝি বুঝতে বুঝিনি বুঝছি বুঝলাম বুঝেছি বোঝা বোঝাবেন বুঝিয়ে লিখি লিখতে
লিখেছি লেখা লিখুন লিখলাম পড়ি পড়তে পড়েছি পড়া পড়ছি পড়ুন শিখি শিখতে শিখেছি শেখা শিখছি শেখার শেখানো দিন দিবেন
দেবেন দিয়েছি দিয়েছেন দিতে দিচ্ছি দিলাম দিলে দেওয়া দেয়া নিন নিতে নিয়েছি নিচ্ছি নেওয়া চাই চাইছি চাচ্ছি চাইলে
চেয়েছিলাম লাগবে লাগছে লাগে লেগেছে আছে আছি আছেন আছো নেই ছিল ছিলাম ছিলেন থাকবে থাকে থাকলে থাকতে গেছে গেলাম
গেলে গিয়েছি যাচ্ছে যাচ্ছি যাবে যাবো যায় যাই যেতে যাওয়া আসবে আসছে এসেছে আসতে আসেনি এসেছি পাচ্ছি পেয়েছি পাই
পাবো পাবেন পাওয়া পাইনি খোলা খুলতে খুলছে শুরু শেষ চালু বন্ধ জমা চেষ্টা

সময় তারিখ আজ আগামীকাল গতকাল সপ্তাহ মাস বছর ঘণ্টা ঘন্টা মিনিট প্রথম দ্বিতীয় তৃতীয় মানুষ কথা ব্যাপার জিনিস অবস্থা
কাজ কাজটা পদ্ধতি উপায় তথ্য বিষয় অংশ ধাপ নিয়ম নির্দেশনা উদাহরণ ব্যাখ্যা বিস্তারিত প্রশ্ন উত্তর সমস্যা সমাধান সাহায্য
সহায়তা অনুরোধ অভিযোগ পরামর্শ মতামত ধারণা অভিজ্ঞতা উন্নতি অগ্রগতি সফলতা লক্ষ্য স্বপ্ন চাকরি ভবিষ্যৎ ইচ্ছা আশা

কোর্স ক্লাস লাইভ ভিডিও রেকর্ডিং মডিউল লেসন পাঠ অধ্যায় অ্যাসাইনমেন্ট এসাইনমেন্ট কুইজ পরীক্ষা ফলাফল নম্বর মার্ক
ফিডব্যাক রিভিউ সার্টিফিকেট মেন্টর শিক্ষক শিক্ষার্থী ছাত্র স্টুডেন্ট ব্যাচ গ্রুপ সাপোর্ট সেশন কনসেপচুয়াল প্র্যাকটিস
অনুশীলন ডেডলাইন সময়সীমা আপডেট অ্যাকাউন্ট একাউন্ট পাসওয়ার্ড লগইন পেমেন্ট টাকা প্রজেক্ট প্রোজেক্ট কোড প্রোগ্রাম
প্রোগ্রামিং ফাংশন ভেরিয়েবল ডাটা ডেটা ডাটাবেস সার্ভার ওয়েবসাইট অ্যাপ লিংক লিঙ্ক ফাইল ফোল্ডার এরর বাগ টার্মিনাল
কম্পিউটার ল্যাপটপ মোবাইল ইন্টারনেট
`;
